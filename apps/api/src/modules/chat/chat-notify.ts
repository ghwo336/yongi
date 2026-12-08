import type { OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { ChatEventSchema } from "@yongi/shared";
import { randomUUID } from "node:crypto";
import pg from "pg";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { ChatStreamHub } from "./chat-stream.hub";
import { ChatRepository } from "./chat.repository";

/** Postgres LISTEN/NOTIFY 채널 이름. */
export const CHAT_NOTIFY_CHANNEL = "yongi_chat";
const RECONNECT_MS = 2_000;

type Notification = { origin: string; userId: string; eventId: string };

/**
 * 다른 프로세스가 저장한 대화 사건을 이 프로세스의 스트림 연결에 보낸다 (chat.md, structure.md: 작업자 프로세스의 `chat.publish`가 api 프로세스의 SSE에 닿아야 한다).
 * 사건을 저장한 프로세스는 저장 뒤 `pg_notify`로 (사용자 id, 사건 id)만 알린다 (사건 내용은 NOTIFY 크기 제한과 개인정보 때문에 싣지 않는다).
 * 받는 프로세스는 사건 id로 행을 읽어 자기 허브에 넣는다. 자기가 낸 알림은 이미 허브에 넣었으므로 건너뛴다.
 * 연결이 끊기면 다시 붙고, 그 사이 놓친 것은 앱이 `Last-Event-ID`로 메운다 (이어받기).
 */
@Injectable()
export class ChatNotifier implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger("ChatNotify");
  /** 이 프로세스(인스턴스)의 표지. 알림에 실어 자기 알림을 가린다. */
  readonly instanceId = randomUUID();
  private client: pg.Client | undefined;
  private stopped = false;
  private reconnect: ReturnType<typeof setTimeout> | undefined;
  /** 알림을 받은 순서대로 하나씩 처리한다. 동시에 처리하면 늦게 저장된 사건이 먼저 나가고, 스트림이 id가 작은 사건을 버려 진행 카드 끝(done)이 사라졌다 (2026-12-08). */
  private queue: Promise<void> = Promise.resolve();

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(ChatStreamHub) private readonly hub: ChatStreamHub,
    @Inject(ChatRepository) private readonly repo: ChatRepository,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.connect();
  }

  async onModuleDestroy(): Promise<void> {
    this.stopped = true;
    if (this.reconnect !== undefined) clearTimeout(this.reconnect);
    const client = this.client;
    this.client = undefined;
    if (client !== undefined) await client.end().catch(() => undefined);
  }

  /** 저장한 사건을 다른 프로세스에 알린다. 못 보내도 저장은 됐으므로 던지지 않는다 (앱이 이어받기로 메운다). */
  async notify(userId: string, eventId: string): Promise<void> {
    const payload: Notification = { origin: this.instanceId, userId, eventId };
    try {
      await this.repo.notify(CHAT_NOTIFY_CHANNEL, JSON.stringify(payload));
    } catch (e) {
      this.logger.warn("대화 사건 알림을 보내지 못했다: " + (e instanceof Error ? e.message : String(e)));
    }
  }

  private async connect(): Promise<void> {
    if (this.stopped) return;
    const client = new pg.Client({ connectionString: this.config.databaseUrl });
    client.on("notification", (msg) => {
      if (msg.channel !== CHAT_NOTIFY_CHANNEL || msg.payload === undefined) return;
      const payload = msg.payload;
      this.queue = this.queue.then(() => this.receive(payload));
    });
    const lost = (reason: string): void => {
      if (this.client !== client) return;
      this.client = undefined;
      this.logger.warn("대화 알림 연결이 끊겼다 (" + reason + "): 다시 붙는다");
      void client.end().catch(() => undefined);
      if (!this.stopped) this.reconnect = setTimeout(() => void this.connect(), RECONNECT_MS);
    };
    client.on("error", (e) => lost(e.message));
    client.on("end", () => lost("종료"));
    try {
      await client.connect();
      this.client = client;
      await client.query("LISTEN " + CHAT_NOTIFY_CHANNEL);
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
    if (n.origin === this.instanceId || typeof n.userId !== "string" || typeof n.eventId !== "string") return;
    try {
      const row = await this.repo.findById(n.eventId);
      if (row === undefined || row.userId !== n.userId || row.role !== "yongi") return;
      this.hub.publish(n.userId, { eventId: row.id, event: ChatEventSchema.parse(row.contentJson) });
    } catch (e) {
      this.logger.warn("받은 대화 알림을 처리하지 못했다: " + (e instanceof Error ? e.message : String(e)));
    }
  }
}
