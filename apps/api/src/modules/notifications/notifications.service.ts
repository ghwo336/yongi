import type { OnModuleInit } from "@nestjs/common";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import type { NotifySettings } from "@yongi/shared";
import { kstParts } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { JobsService } from "../jobs/jobs.service";
import { sendsInQuietHours, settingFor } from "./notification-kinds";
import type { ErrandUpdateKind, NotificationKind } from "./notification-kinds";
import { NotificationsRepository } from "./notifications.repository";
import type { SettingsRow } from "./notifications.repository";
import { PUSH_SENDER } from "./push-sender";
import type { PushSender } from "./push-sender";

/** 보내는 모듈이 문구와 딥링크를 준다 (이 모듈은 문구를 쓰지 않는다). 본문에 금액과 가게 이름 외 민감 정보를 넣지 않는 것은 보내는 쪽 몫. */
/**
 * 딥링크는 앱 스킴 한 모양만 보낸다 (tech/app/notifications.md: `yongi://`): 심부름은 `yongi://errands/<id>`, 대화는 `yongi://chat`.
 * 스킴이 빠진 옛 모양(`errands/<id>`)이 와도 이 모양으로 맞춘다 (운영 HTTPS 링크는 앱이 따로 연다).
 */
export function normalizeDeepLink(link: string): string {
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(link)) return link;
  return "yongi://" + link.replace(/^\/+/, "");
}

export type PushPayload = { title: string; body: string; deepLink: string; errandUpdate?: ErrandUpdateKind };
export type SendResult = "sent" | "deferred" | "duplicate" | "suppressed";

const MINUTE_MS = 60_000;
const FLUSH_BATCH = 200;

function toSettings(row: SettingsRow): NotifySettings {
  return {
    storeAccepted: row.storeAccepted,
    done: row.done,
    failed: row.failed,
    subscriptionReminder: row.subscriptionReminder,
    quietHours: { startMin: row.quietStartMin, endMin: row.quietEndMin },
  };
}

const DEFAULT_SETTINGS: NotifySettings = {
  storeAccepted: true,
  done: true,
  failed: true,
  subscriptionReminder: true,
  quietHours: { startMin: 22 * 60, endMin: 8 * 60 },
};

/** 푸시 보내기, 알림 설정, 조용한 시간, 중복 제거 (notifications.md). */
@Injectable()
export class NotificationsService implements OnModuleInit {
  private readonly logger = new Logger("Notifications");

  constructor(
    @Inject(NotificationsRepository) private readonly repo: NotificationsRepository,
    @Inject(PUSH_SENDER) private readonly sender: PushSender,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(JobsService) private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    // 조용한 시간 끝을 사용자마다 따로 두지 않고 매분 보낼 때가 된 것을 보낸다 (멱등).
    this.jobs.register("notifications.flush", async () => void (await this.flushDue()), { cron: "* * * * *" });
  }

  async registerToken(userId: string, token: string, platform: "ios" | "android"): Promise<void> {
    await this.repo.upsertToken(userId, token, platform);
  }

  async getSettings(userId: string): Promise<NotifySettings> {
    const row = await this.repo.findSettings(userId);
    return row === undefined ? DEFAULT_SETTINGS : toSettings(row);
  }

  async updateSettings(userId: string, patch: Partial<NotifySettings>): Promise<NotifySettings> {
    const { quietHours, ...switches } = patch;
    const row = await this.repo.upsertSettings(userId, {
      ...(switches.storeAccepted === undefined ? {} : { storeAccepted: switches.storeAccepted }),
      ...(switches.done === undefined ? {} : { done: switches.done }),
      ...(switches.failed === undefined ? {} : { failed: switches.failed }),
      ...(switches.subscriptionReminder === undefined ? {} : { subscriptionReminder: switches.subscriptionReminder }),
      ...(quietHours === undefined ? {} : { quietStartMin: quietHours.startMin, quietEndMin: quietHours.endMin }),
    });
    return toSettings(row);
  }

  /**
   * 푸시 하나. `key`가 같으면 한 번만 (사건 하나 = 키 하나). 꺼진 종류는 보내지 않고, 조용한 시간이면 끝날 때까지 모은다.
   * `limit_question`은 끌 수 없다 (스위치가 없다). 조용한 시간에도 바로 보내는 종류는 표 (notification-kinds)를 따른다.
   */
  async send(userId: string, kind: NotificationKind, key: string, payload: PushPayload): Promise<SendResult> {
    const settings = await this.getSettings(userId);
    const switchName = settingFor(kind, payload.errandUpdate);
    if (switchName !== null && !settings[switchName]) return "suppressed";
    const nowMs = this.clock.nowMs();
    const quietEndMs = sendsInQuietHours(kind, payload.errandUpdate) ? null : this.quietEndMs(nowMs, settings.quietHours);
    const id = uuidv7();
    const claimed = await this.repo.claim({
      id,
      userId,
      kind,
      key,
      payloadJson: payload,
      scheduledFor: quietEndMs === null ? null : new Date(quietEndMs),
    });
    if (!claimed) return "duplicate";
    if (quietEndMs !== null) return "deferred";
    await this.deliver(id, userId, payload);
    return "sent";
  }

  /** `notifications.flush`: 모아 둔 것과 보내기에 실패해 남은 것을 보낸다. 같은 키는 한 번만 나간다. */
  async flushDue(): Promise<number> {
    const rows = await this.repo.dueUnsent(new Date(this.clock.nowMs()), FLUSH_BATCH);
    let count = 0;
    for (const row of rows) {
      try {
        await this.deliver(row.id, row.userId, row.payloadJson as PushPayload);
        count += 1;
      } catch {
        this.logger.warn("푸시 보내기 실패, 다음에 다시 시도: " + row.kind);
      }
    }
    return count;
  }

  @OnEvent(EVENTS.accountDeleted)
  async onAccountDeleted(event: AccountDeletedEvent): Promise<void> {
    await this.repo.removeUser(event.userId);
  }

  private async deliver(id: string, userId: string, payload: PushPayload): Promise<void> {
    const tokens = await this.repo.tokensOf(userId);
    if (tokens.length > 0) {
      await this.sender.send(tokens.map((to) => ({ to, title: payload.title, body: payload.body, data: { deepLink: normalizeDeepLink(payload.deepLink) } })));
    }
    await this.repo.markSent(id, new Date(this.clock.nowMs()));
  }

  /** 지금이 조용한 시간이면 끝나는 시각(ms), 아니면 null. 시작과 끝이 같으면 조용한 시간이 없다. 자정을 넘길 수 있다. */
  private quietEndMs(nowMs: number, quiet: { startMin: number; endMin: number }): number | null {
    const { startMin, endMin } = quiet;
    if (startMin === endMin) return null;
    const parts = kstParts(nowMs);
    const minute = parts.hour * 60 + parts.minute;
    const inQuiet = startMin < endMin ? minute >= startMin && minute < endMin : minute >= startMin || minute < endMin;
    if (!inQuiet) return null;
    const untilEnd = (endMin - minute + 1440) % 1440;
    const startOfMinute = nowMs - (nowMs % MINUTE_MS);
    return startOfMinute + untilEnd * MINUTE_MS;
  }
}
