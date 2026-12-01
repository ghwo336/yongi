import type { OnApplicationBootstrap, OnApplicationShutdown } from "@nestjs/common";
import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { PgBoss } from "pg-boss";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";

export type JobContext = { jobId: string; key: string; attempt: number };
export type JobHandler<P> = (payload: P, ctx: JobContext) => Promise<void>;
export type JobOptions = {
  /** 실패 재시도 상한 (기본 5). 넘으면 운영 알림(로그)을 남기고 실패로 둔다. */
  retryLimit?: number;
  /** 첫 재시도 대기(초). 이후 지수로 늘어난다 (기본 2). */
  retryDelaySec?: number;
  /** 주기 작업: 5칸 크론 식 (UTC). 작업자 프로세스가 시작할 때 등록한다. 넣는 키는 작업 이름이다. */
  cron?: string;
};

/** 시험에서 폴링을 줄이는 자리. 운영에서는 제공하지 않는다. */
export const JOBS_TUNING = "JOBS_TUNING";
export type JobsTuning = { pollingIntervalSeconds?: number };

export const DEFAULT_RETRY_LIMIT = 5;

/**
 * 돈과 전화를 다루는 작업은 자동 재시도하지 않는다 (CLAUDE.md 9). 이름이 payment., calls., deal.(중고 에스크로 운영자 거래)로 시작하면 재시도 횟수가 0이다.
 * (미뤄 건 전화 `calls.scheduled` 같은 작업. 실패하면 사람이 다시 누를 때만 다시 한다.) 처리기를 등록하는 쪽이든 넣기만 하는 쪽이든 같은 규칙이다.
 */
export const NO_RETRY_JOB_PREFIXES: readonly string[] = ["payment.", "calls.", "deal."];

export function retryLimitFor(name: string, requested?: number): number {
  if (NO_RETRY_JOB_PREFIXES.some((p) => name.startsWith(p))) {
    if (requested !== undefined && requested > 0) throw new Error("결제, 전화 작업은 자동 재시도하지 않는다: " + name);
    return 0;
  }
  return requested ?? DEFAULT_RETRY_LIMIT;
}

type Registered = { handler: JobHandler<unknown>; options: JobOptions; started: boolean };

/**
 * 작업 큐와 작업자 (pg-boss, Postgres 기반). 업무 규칙은 없다.
 * 각 모듈이 `register(name, handler)`로 처리기를 등록하고 `enqueue(name, key, payload)`로 넣는다 (jobs.md).
 * 큐는 적어도 한 번 전달이다. 같은 키가 이미 대기 중이면 새로 넣지 않는다(`short` 정책). 처리기는 두 번 돌아도 결과가 같아야 한다.
 * 처리기는 WORKER=1(작업자 프로세스)에서만 돈다. api 프로세스는 넣기만 한다 (docs infra: worker는 jobs 작업자만).
 */
@Injectable()
export class JobsService implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger("Jobs");
  private readonly handlers = new Map<string, Registered>();
  private readonly queues = new Set<string>();
  private boss: PgBoss | undefined;
  private startPromise: Promise<PgBoss> | undefined;

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Optional() @Inject(JOBS_TUNING) private readonly tuning?: JobsTuning,
  ) {}

  /** 작업 처리기를 등록한다. 이름마다 하나. 시작 뒤에 등록해도 바로 일을 받는다. */
  register<P>(name: string, handler: JobHandler<P>, options: JobOptions = {}): void {
    if (this.handlers.has(name)) throw new Error("이미 등록된 작업 이름: " + name);
    retryLimitFor(name, options.retryLimit);
    const entry: Registered = { handler: handler as JobHandler<unknown>, options, started: false };
    this.handlers.set(name, entry);
    if (this.boss !== undefined && this.config.worker) void this.startWorker(name, entry);
  }

  /**
   * 작업을 넣는다. `key`는 멱등 키 (jobs.md 표): 같은 이름, 같은 키가 대기 중이면 넣지 않고 false.
   * `runAt`이 있으면 그때부터 돈다.
   */
  async enqueue(name: string, key: string, payload: object, runAt?: Date): Promise<boolean> {
    const boss = await this.ensureStarted();
    await this.ensureQueue(boss, name, this.handlers.get(name)?.options ?? {});
    const id = await boss.send(name, { key, payload }, {
      singletonKey: key,
      ...(runAt === undefined ? {} : { startAfter: runAt }),
    });
    return id !== null;
  }

  /** 대기 중이거나 도는 작업 수 (health 큐 밀림). */
  async backlog(): Promise<number> {
    const boss = await this.ensureStarted();
    let total = 0;
    for (const name of this.queues) {
      const stats = await boss.getQueueStats(name);
      total += stats.reduce((sum, s) => sum + s.queuedCount, 0);
    }
    return total;
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.ensureStarted();
  }

  async onApplicationShutdown(): Promise<void> {
    const pending = this.startPromise;
    this.boss = undefined;
    this.startPromise = undefined;
    if (pending === undefined) return;
    const boss = await pending;
    await boss.stop({ graceful: true, timeout: 5000 });
  }

  private ensureStarted(): Promise<PgBoss> {
    this.startPromise ??= this.start();
    return this.startPromise;
  }

  private async start(): Promise<PgBoss> {
    const boss = new PgBoss({
      connectionString: this.config.databaseUrl,
      // 유지 보수와 크론은 작업자 프로세스가 한다.
      supervise: this.config.worker,
      schedule: this.config.worker,
    });
    boss.on("error", (e) => this.logger.error("pg-boss: " + e.message));
    await boss.start();
    this.boss = boss;
    if (this.config.worker) {
      for (const [name, entry] of this.handlers) await this.startWorker(name, entry);
    }
    return boss;
  }

  private async ensureQueue(boss: PgBoss, name: string, options: JobOptions): Promise<void> {
    if (this.queues.has(name)) return;
    const queue = { retryLimit: retryLimitFor(name, options.retryLimit), retryDelay: options.retryDelaySec ?? 2, retryBackoff: true };
    await boss.createQueue(name, { policy: "short", ...queue });
    // 이미 있던 큐(옛 정책)도 지금 규칙대로 맞춘다: createQueue는 있는 큐를 바꾸지 않는다
    await boss.updateQueue(name, queue);
    this.queues.add(name);
  }

  private async startWorker(name: string, entry: Registered): Promise<void> {
    if (entry.started || this.boss === undefined) return;
    entry.started = true;
    const boss = this.boss;
    await this.ensureQueue(boss, name, entry.options);
    if (entry.options.cron !== undefined) await boss.schedule(name, entry.options.cron, { key: name, payload: {} });
    const retryLimit = retryLimitFor(name, entry.options.retryLimit);
    await boss.work<{ key: string; payload: unknown }>(
      name,
      { includeMetadata: true, ...(this.tuning?.pollingIntervalSeconds === undefined ? {} : { pollingIntervalSeconds: this.tuning.pollingIntervalSeconds }) },
      async (jobs) => {
        for (const job of jobs) {
          const attempt = job.retryCount + 1;
          try {
            await entry.handler(job.data.payload, { jobId: job.id, key: job.data.key, attempt });
          } catch (e) {
            if (job.retryCount >= retryLimit) {
              // 상한을 넘으면 운영 알림 (지금은 로그. 키, 페이로드는 찍지 않는다).
              this.logger.error("작업 재시도 상한 초과: " + name + " (키 " + job.data.key + ")");
            }
            throw e;
          }
        }
      },
    );
  }
}
