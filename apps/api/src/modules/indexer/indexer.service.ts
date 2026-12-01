import type { OnModuleInit } from "@nestjs/common";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { AppError, bytes32ToErrandRef } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { EVENTS } from "../../common/events";
import type { ChainLimitChangedEvent, ChainPausedChangedEvent } from "../../common/events";
import { ChainReader } from "../chain/chain-reader";
import type { RouterLog } from "../chain/chain-reader";
import { ErrandsService } from "../errands/errands.service";
import { JobsService } from "../jobs/jobs.service";
import { IndexerRepository } from "./indexer.repository";

/** 이 모듈이 읽는 곳의 이름 (chain_cursor 한 줄). */
export const CURSOR_NAME = "errand-router";
export const JOB_INDEXER_POLL = "indexer.poll";
/**
 * 결제, 환불 로그를 판정하는 작업의 이름. 처리기는 errand-actions가 등록한다 (indexer는 errand-actions를 import하지 않는다, 모듈 표).
 * 로그만 믿고 상태를 옮기지 않는다: 남이 같은 errandRef로 다른 금액을 냈을 수 있어, 카드 값과 맞는지 payment.judge가 본다.
 */
export const JOB_CHAIN_LOG = "errand.chain_log";
export const POLL_EVERY_MS = 3_000;
/** 한 번에 읽는 블록 수 상한 (RPC 범위 제한). */
export const MAX_BLOCK_RANGE = 2_000n;
/** 되감기 대비: 가장 최근 몇 블록은 읽지 않는다 (마루 확정 깊이는 확인 필요, 설정으로 바꾼다). */
export const DEFAULT_CONFIRMATIONS = 1n;

export type PollResult = { fromBlock: bigint; toBlock: bigint; logs: number; enqueued: number };

/**
 * ErrandRouter 이벤트 따라가기 (indexer.md). 읽기만 한다: 마지막으로 읽은 블록(`chain_cursor`) 다음부터 확정 깊이까지.
 * 결제, 환불 로그는 그 심부름이 있을 때만 판정 작업으로 넘기고, 한도, 멈춤 바뀜은 사건으로 알린다. 같은 로그가 몇 번 와도 결과는 같다
 * (작업 키 = txHash:logIndex, 적용은 errands의 (txHash, logIndex) 유일 키).
 * 체인 설정(배포 주소, 시작 블록)이 없으면 있는 척하지 않고 거절한다 (`poll`이 던진다).
 */
@Injectable()
export class IndexerService implements OnModuleInit {
  private readonly logger = new Logger("Indexer");
  private warnedUnconfigured = false;

  constructor(
    @Inject(ChainReader) protected readonly chain: ChainReader,
    @Inject(ErrandsService) protected readonly errands: ErrandsService,
    @Inject(JobsService) protected readonly jobs: JobsService,
    @Inject(IndexerRepository) private readonly repo: IndexerRepository,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  confirmations: bigint = DEFAULT_CONFIRMATIONS;

  onModuleInit(): void {
    // 크론은 1분이 가장 짧다. 3초 간격은 처리기가 다음 번을 스스로 건다 (같은 키는 하나만 대기).
    this.jobs.register(JOB_INDEXER_POLL, async () => void (await this.tick()), { cron: "* * * * *" });
  }

  /** 작업 처리기: 한 번 읽고 3초 뒤 다음 번을 건다. 설정이 없으면 한 번만 알리고 건너뛴다 (재시도 폭주 없음). */
  async tick(): Promise<PollResult | null> {
    try {
      return await this.poll();
    } catch (e) {
      if (e instanceof AppError) {
        if (!this.warnedUnconfigured) this.logger.warn("인덱서가 읽지 못했다: " + e.message);
        this.warnedUnconfigured = true;
        return null;
      }
      throw e;
    } finally {
      const next = Math.floor(this.clock.nowMs() / POLL_EVERY_MS) + 1;
      await this.jobs.enqueue(JOB_INDEXER_POLL, "tick:" + next, {}, new Date(next * POLL_EVERY_MS));
    }
  }

  /** 새 블록의 ErrandRouter 로그를 읽어 넘긴다. 읽은 만큼 커서를 앞으로 옮긴다 (넘기기가 끝난 뒤에). */
  async poll(): Promise<PollResult> {
    const start = (await this.repo.get(CURSOR_NAME)) ?? this.chain.routerFromBlock() - 1n;
    const latest = await this.chain.latestBlock();
    const safe = latest.number - this.confirmations;
    const fromBlock = start + 1n;
    if (safe < fromBlock) return { fromBlock, toBlock: start, logs: 0, enqueued: 0 };
    const toBlock = safe - fromBlock + 1n > MAX_BLOCK_RANGE ? fromBlock + MAX_BLOCK_RANGE - 1n : safe;
    const logs = await this.chain.router.logs({ fromBlock, toBlock, names: ["ErrandPaid", "ErrandRefunded", "ServiceLimitSet", "Paused"] });
    this.warnedUnconfigured = false;
    const seen = new Set<string>();
    let enqueued = 0;
    for (const log of logs) {
      const key = log.txHash + ":" + log.logIndex;
      if (seen.has(key)) continue;
      seen.add(key);
      if (await this.handle(log, key)) enqueued += 1;
    }
    await this.repo.advance(CURSOR_NAME, toBlock);
    return { fromBlock, toBlock, logs: seen.size, enqueued };
  }

  private async handle(log: RouterLog, key: string): Promise<boolean> {
    if (log.name === "ServiceLimitSet") {
      this.events.emit(EVENTS.chainLimitChanged, { wallet: String(log.args["wallet"]), serviceId: String(log.args["serviceId"]) } satisfies ChainLimitChangedEvent);
      return false;
    }
    if (log.name === "Paused") {
      this.events.emit(EVENTS.chainPausedChanged, { wallet: String(log.args["wallet"]), paused: log.args["paused"] === true } satisfies ChainPausedChangedEvent);
      return false;
    }
    if (log.name !== "ErrandPaid" && log.name !== "ErrandRefunded") return false;
    let errandId: string;
    try {
      errandId = bytes32ToErrandRef(String(log.args["errandRef"]));
    } catch {
      this.logger.warn("errandRef가 심부름 id 모양이 아니다 (" + key + ")");
      return false;
    }
    const errand = await this.errands.find(errandId);
    if (errand === null) {
      // 우리 심부름이 아닌 결제 (다른 앱, 다른 서비스). 지어내지 않고 건너뛴다.
      return false;
    }
    const kind = log.name === "ErrandPaid" ? "paid" : "refunded";
    return this.jobs.enqueue(JOB_CHAIN_LOG, key, { errandId, kind });
  }
}
