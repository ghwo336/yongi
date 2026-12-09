import type { OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import type { PeerEvent } from "@yongi/shared";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { EVENTS } from "../../common/events";
import type { ErrandChangedEvent, PeerLineEvent } from "../../common/events";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { PeerRepository } from "./peer.repository";
import { PeerService } from "./peer.service";

export type PeerSubscriber = { send(event: PeerEvent): void; close(): void };

/** Postgres LISTEN/NOTIFY 채널 이름 (대화 사건과 따로). */
export const PEER_NOTIFY_CHANNEL = "yongi_peer";
const RECONNECT_MS = 2_000;

/** 다른 프로세스에 알리는 것: 줄이 적혔다(line) 또는 이 심부름의 상태가 바뀌었다(errand). 내용은 싣지 않고 받는 쪽이 읽는다. */
type Notification = { origin: string; kind: "line"; threadId: string; lineId: string } | { origin: string; kind: "errand"; errandId: string };

/**
 * 용이끼리 탭의 실시간 (Y-36, GET /peer/stream). 줄이 적히거나 심부름 상태가 바뀌면, 그 이야기의 두 사용자 중 이 프로세스에 연결이 있는 쪽에
 * 그 사람의 눈으로 본 사건(`{ threadId, message?, status? }`)을 보낸다. 저장하는 사건이 아니라 이어받기는 없다 (앱이 다시 붙으면 GET으로 메운다).
 * 줄과 심부름 상태는 다른 프로세스(작업자)에서 바뀔 수 있어 대화 사건처럼 `pg_notify`로 알리고 받은 쪽이 읽는다 (자기가 낸 알림은 건너뛴다).
 * 이 사건에는 돈도, 숨기는 값도 없다 (peer가 준 보는 사람의 눈의 재료뿐).
 */
@Injectable()
export class PeerFeed implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("PeerFeed");
  readonly instanceId = randomUUID();
  private readonly subscribers = new Map<string, Set<PeerSubscriber>>();
  private client: pg.Client | undefined;
  private stopped = false;
  private reconnect: ReturnType<typeof setTimeout> | undefined;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    @Inject(PeerService) private readonly peer: PeerService,
    @Inject(PeerRepository) private readonly repo: PeerRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  subscribe(userId: string, sub: PeerSubscriber): () => void {
    const set = this.subscribers.get(userId) ?? new Set<PeerSubscriber>();
    set.add(sub);
    this.subscribers.set(userId, set);
    return () => {
      set.delete(sub);
      if (set.size === 0) this.subscribers.delete(userId);
    };
  }

  connections(userId: string): number {
    return this.subscribers.get(userId)?.size ?? 0;
  }

  async onModuleInit(): Promise<void> {
    await this.connect();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    if (this.reconnect !== undefined) clearTimeout(this.reconnect);
    for (const set of this.subscribers.values()) for (const sub of [...set]) sub.close();
    this.subscribers.clear();
    const client = this.client;
    this.client = undefined;
    if (client !== undefined) await client.end().catch(() => undefined);
  }

  /** 줄이 적히는 일을 기다리게 하지 않는다 (알림은 곁다리). */
  @OnEvent(EVENTS.peerLine)
  onLine(event: PeerLineEvent): void {
    void this.handleLine(event);
  }

  @OnEvent(EVENTS.errandChanged)
  onErrandChanged(event: ErrandChangedEvent): void {
    void this.handleErrand(event.errandId);
  }

  async handleLine(event: PeerLineEvent): Promise<void> {
    try {
      await this.deliverLine(event.threadId, event.lineId);
      await this.notify({ origin: this.instanceId, kind: "line", threadId: event.threadId, lineId: event.lineId });
    } catch (e) {
      this.logger.warn("용이끼리 말 알림 실패: " + (e instanceof Error ? e.message : String(e)));
    }
  }

  /** 이야기에 참여한 심부름이 바뀐 때만 다른 프로세스에 알린다 (심부름은 거의 이야기와 상관없다). */
  async handleErrand(errandId: string): Promise<void> {
    try {
      if ((await this.deliverErrand(errandId)) > 0) await this.notify({ origin: this.instanceId, kind: "errand", errandId });
    } catch (e) {
      this.logger.warn("용이끼리 상태 알림 실패: " + (e instanceof Error ? e.message : String(e)));
    }
  }

  /** 줄 하나: 이 프로세스에 연결이 있는 참여자에게, 그 사람의 눈으로 본 말과 상태를 보낸다. */
  private async deliverLine(threadId: string, lineId: string): Promise<void> {
    for (const userId of await this.peer.participantsOfThread(threadId)) {
      if (this.connections(userId) === 0) continue;
      const view = await this.peer.streamViewOf(threadId, userId, lineId);
      if (view?.message !== undefined) this.send(userId, { threadId, message: view.message, status: view.status });
    }
  }

  /** 심부름 상태가 바뀜: 그 심부름이 참여한 이야기마다, 참여자에게 지금 상태를 보낸다. */
  private async deliverErrand(errandId: string): Promise<number> {
    const threadIds = await this.peer.threadIdsOfErrand(errandId);
    for (const threadId of threadIds) {
      for (const userId of await this.peer.participantsOfThread(threadId)) {
        if (this.connections(userId) === 0) continue;
        const view = await this.peer.streamViewOf(threadId, userId);
        if (view !== undefined) this.send(userId, { threadId, status: view.status });
      }
    }
    return threadIds.length;
  }

  private send(userId: string, event: PeerEvent): void {
    for (const sub of this.subscribers.get(userId) ?? []) sub.send(event);
  }

  private async notify(n: Notification): Promise<void> {
    try {
      await this.repo.notify(PEER_NOTIFY_CHANNEL, JSON.stringify(n));
    } catch (e) {
      this.logger.warn("용이끼리 알림을 보내지 못했다: " + (e instanceof Error ? e.message : String(e)));
    }
  }

  private async connect(): Promise<void> {
    if (this.stopped) return;
    const client = new pg.Client({ connectionString: this.config.databaseUrl });
    client.on("notification", (msg) => {
      if (msg.channel !== PEER_NOTIFY_CHANNEL || msg.payload === undefined) return;
      const payload = msg.payload;
      this.queue = this.queue.then(() => this.receive(payload));
    });
    const lost = (reason: string): void => {
      if (this.client !== client) return;
      this.client = undefined;
      this.logger.warn("용이끼리 알림 연결이 끊겼다 (" + reason + "): 다시 붙는다");
      void client.end().catch(() => undefined);
      if (!this.stopped) this.reconnect = setTimeout(() => void this.connect(), RECONNECT_MS);
    };
    client.on("error", (e) => lost(e.message));
    client.on("end", () => lost("종료"));
    try {
      await client.connect();
      this.client = client;
      await client.query("LISTEN " + PEER_NOTIFY_CHANNEL);
    } catch (e) {
      this.client = client;
      lost(e instanceof Error ? e.message : String(e));
    }
  }

  private async receive(raw: string): Promise<void> {
    let n: Notification;
    try {
      n = JSON.parse(raw) as Notification;
    } catch {
      return;
    }
    if (n.origin === this.instanceId) return;
    try {
      if (n.kind === "line" && typeof n.threadId === "string" && typeof n.lineId === "string") await this.deliverLine(n.threadId, n.lineId);
      else if (n.kind === "errand" && typeof n.errandId === "string") void (await this.deliverErrand(n.errandId));
    } catch (e) {
      this.logger.warn("받은 용이끼리 알림을 처리하지 못했다: " + (e instanceof Error ? e.message : String(e)));
    }
  }
}
