import type { OnModuleInit } from "@nestjs/common";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { EventEmitter2, OnEvent } from "@nestjs/event-emitter";
import { AppError, formatWon } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import type { ConfirmCard } from "@yongi/shared";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent, ChatPublishEvent, ErrandChangedEvent, ErrandConfirmedEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { SubscriptionPlanSchema } from "../cards/errand-record";
import type { SubscriptionPlan } from "../cards/errand-record";
import { clockText } from "../cards/subscription-cards";
import { CardsService } from "../cards/cards.service";
import { ConsentService } from "../consent/consent.service";
import { ErrandActionsService } from "../errand-actions/errand-actions.service";
import { JobsService } from "../jobs/jobs.service";
import { NotificationsService } from "../notifications/notifications.service";
import { UsersService } from "../users/users.service";
import { SubscriptionsRepository } from "./subscriptions.repository";
import type { SubscriptionRow } from "./subscriptions.repository";

export const JOB_SUBSCRIPTION_TICK = "subscription.tick";
export const JOB_SUBSCRIPTION_REMIND = "subscription.remind";
export const JOB_SUBSCRIPTION_EXPIRE_ROUND = "subscription.expire_round";
/** 회차 확인을 누를 수 있는 시간 (subscription.md: 설정값, 기본 12시간). 이 시간 안에 안 누르면 그 회차는 건너뛴다 (Q-15는 열려 있어 문서의 건너뛰기를 따른다). */
export const ROUND_PRESS_MS = 12 * 60 * 60 * 1000;
/** 하루 전 알림 (subscription.md: "정기 결제 하루 전"). */
export const REMIND_BEFORE_MS = 24 * 60 * 60 * 1000;
const BATCH = 50;

export type SubscriptionView = { id: string; serviceId: string; status: "active" | "paused" | "ended"; nextAtMs: number | null; remaining: number | null; label: string };

/**
 * subscriptions: 구독 행, 회차 만들기 (subscriptions.md, subscription.md).
 * 구독은 시작 카드의 한도 서명이 체인에서 확인된 뒤(`errand.confirmed`) 만든다. 회차 시각이 되면 (`subscription.tick`) 회차 심부름을 확인 카드로 만든다:
 * 결제는 사용자가 그 카드를 한 번 누른 뒤에만 일어난다 (Y-06). 이 모듈은 돈을 옮기지도 결제를 시작하지도 않는다 (카드를 만들고 알림을 보낼 뿐).
 * 안 누른 회차는 정한 시간 뒤 건너뛴다(`subscription.expire_round`). 작업은 모두 자동 재시도하지 않는다 (retryLimit 0): 같은 회차는 (구독, 회차 번호)로 한 번만 만든다.
 */
@Injectable()
export class SubscriptionsService implements OnModuleInit {
  private readonly logger = new Logger("Subscriptions");

  constructor(
    @Inject(ErrandActionsService) protected readonly errandActions: ErrandActionsService,
    @Inject(NotificationsService) protected readonly notifications: NotificationsService,
    @Inject(JobsService) protected readonly jobs: JobsService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(CardsService) private readonly cards: CardsService,
    @Inject(ConsentService) private readonly consent: ConsentService,
    @Inject(SubscriptionsRepository) private readonly repo: SubscriptionsRepository,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    const once = (name: string, run: () => Promise<unknown>) => async (): Promise<void> => {
      try {
        await run();
      } catch (e) {
        this.logger.error("운영 알림: " + name + " 작업이 실패했다: " + (e instanceof Error ? e.message : String(e)));
      }
    };
    this.jobs.register(JOB_SUBSCRIPTION_TICK, once(JOB_SUBSCRIPTION_TICK, () => this.tick()), { cron: "* * * * *", retryLimit: 0 });
    this.jobs.register(JOB_SUBSCRIPTION_REMIND, once(JOB_SUBSCRIPTION_REMIND, () => this.remind()), { cron: "* * * * *", retryLimit: 0 });
    this.jobs.register<{ errandId: string }>(
      JOB_SUBSCRIPTION_EXPIRE_ROUND,
      async (p) => {
        try {
          await this.errandActions.expireRound(p.errandId);
        } catch (e) {
          this.logger.error("운영 알림: 회차 건너뛰기에 실패했다: " + (e instanceof Error ? e.message : String(e)));
        }
      },
      { retryLimit: 0 },
    );
  }

  // ---------------------------------------------------------------- 만들기

  /** 구독 시작 카드의 한도 서명이 확인됐다: 구독 행을 만든다 (같은 시작 카드로는 한 번). 첫 회차 시각이 지났으면 다음 tick이 바로 첫 회차를 낸다. */
  @OnEvent(EVENTS.errandConfirmed)
  async onConfirmed(event: ErrandConfirmedEvent): Promise<void> {
    if (event.what !== "subscription_start") return;
    const plan = SubscriptionPlanSchema.parse(event.plan);
    await this.repo.insert({
      id: uuidv7(),
      userId: event.userId,
      serviceId: event.serviceId,
      planJson: plan,
      periodSec: plan.periodSec,
      nextAt: new Date(plan.firstAtMs),
      remaining: plan.rounds ?? null,
      status: "active",
      startErrandId: event.errandId,
    });
  }

  // ---------------------------------------------------------------- 회차 (subscription.tick)

  /** `subscription.tick`: 회차 시각이 지난 구독마다 그 회차의 확인 카드를 낸다. 한 번 돌려도, 두 번 돌려도 같은 회차는 하나다. */
  async tick(): Promise<{ asked: number; skipped: number; ended: number }> {
    const now = this.clock.nowMs();
    const result = { asked: 0, skipped: 0, ended: 0 };
    for (const sub of await this.repo.due(now, BATCH)) {
      try {
        const outcome = await this.runRound(sub, now);
        if (outcome !== null) result[outcome] += 1;
      } catch (e) {
        this.logger.error("운영 알림: 구독 회차를 만들지 못했다 (구독 " + sub.id + "): " + (e instanceof Error ? e.message : String(e)));
      }
    }
    return result;
  }

  private async runRound(sub: SubscriptionRow, now: number): Promise<"asked" | "skipped" | "ended" | null> {
    if (sub.nextAt === null) return null;
    const plan = SubscriptionPlanSchema.parse(sub.planJson);
    const roundNo = sub.roundsMade + 1;
    const atMs = sub.nextAt.getTime();
    const nextAt = atMs + sub.periodSec * 1000;
    const remaining = sub.remaining === null ? null : sub.remaining - 1;
    const finished = (remaining !== null && remaining <= 0) || (plan.endsAtMs !== undefined && nextAt > plan.endsAtMs);
    // 정한 시간이 이미 지난 회차(서버가 오래 꺼져 있었다)와 서버 멈춤인 사용자의 회차는 만들지 않고 건너뛴다 (멈춤은 회차 카드를 만들지 않는다)
    const skip = atMs < now - ROUND_PRESS_MS || (await this.users.isServerPaused(sub.userId));
    const moved = await this.repo.claimRound(sub, roundNo, skip ? "skipped" : "pending", { nextAt: finished ? null : new Date(nextAt), remaining, status: finished ? "ended" : "active" });
    if (!moved) return null;
    if (skip) return finished ? "ended" : "skipped";
    try {
      const made = await this.errandActions.createRound({ userId: sub.userId, serviceId: sub.serviceId, subscriptionId: sub.id, round: roundNo, atMs, nextAtMs: finished ? null : nextAt, plan });
      await this.repo.setRound(sub.id, roundNo, { errandId: made.errand.id, state: "asked" });
      await this.jobs.enqueue(JOB_SUBSCRIPTION_EXPIRE_ROUND, made.errand.id, { errandId: made.errand.id }, new Date(now + ROUND_PRESS_MS));
      await this.notifications.send(sub.userId, "confirm_needed", sub.id + ":" + String(roundNo), {
        title: await this.pushTitle(sub.userId),
        // 본문은 그 푸시가 여는 카드의 용이 말 그대로 (push.md 결정: 새 문구 없음)
        body: made.card.say,
        deepLink: "yongi://chat",
      });
      return finished ? "ended" : "asked";
    } catch (e) {
      await this.repo.setRound(sub.id, roundNo, { state: "failed" });
      if (e instanceof AppError && e.code === "SERVICE_UNAVAILABLE") {
        // 구독처가 서비스를 끝냈다 (목 스위치): 구독을 끝낸다 (subscription.md 예외 표)
        await this.repo.end(sub.id);
        await this.say(sub.userId, plan.label + " 구독이 끝났대용");
        return "ended";
      }
      throw e;
    }
  }

  // ---------------------------------------------------------------- 하루 전 알림 (subscription.remind)

  /** `subscription.remind`: 다음 회차가 하루 안으로 다가온 구독에 한 번 알린다. 알림 설정이 꺼져 있으면 notifications가 보내지 않는다. */
  async remind(): Promise<number> {
    const now = this.clock.nowMs();
    let sent = 0;
    for (const sub of await this.repo.remindDue(now, REMIND_BEFORE_MS, BATCH)) {
      if (sub.nextAt === null) continue;
      const roundNo = sub.roundsMade + 1;
      if (!(await this.repo.markReminded(sub.id, roundNo))) continue;
      const plan = SubscriptionPlanSchema.parse(sub.planJson);
      // PushMore 보드: "내일 아침 8시에 아메리카노 4,500원 결제할 거예용."
      const body = "내일 " + clockText(sub.nextAt.getTime()) + "에 " + plan.productName + " " + formatWon(BigInt(plan.amountAokrw)) + " 결제할 거예용.";
      await this.notifications.send(sub.userId, "subscription_reminder", sub.id + ":" + String(roundNo) + ":remind", { title: await this.pushTitle(sub.userId), body, deepLink: "yongi://chat" });
      sent += 1;
    }
    return sent;
  }

  // ---------------------------------------------------------------- 건너뜀 말

  /** 회차 심부름이 건너뛰어졌다(사용자가 "건너뛸래"를 눌렀거나 정한 시간이 지났다): SubRound 보드의 용이 말을 보낸다. 다음 회차가 없으면 앞 문장만. */
  @OnEvent(EVENTS.errandChanged)
  async onErrandChanged(event: ErrandChangedEvent): Promise<void> {
    if (event.to !== "cancelled" || event.eventType !== "declined") return;
    const round = await this.repo.roundOfErrand(event.errandId);
    if (round === undefined) return;
    const sub = await this.repo.find(round.subscriptionId);
    const more = sub !== undefined && sub.status === "active" && sub.nextAt !== null;
    await this.say(event.userId, more ? "이번 주는 건너뛰었어용. 다음 주에 다시 물어볼게용." : "이번 주는 건너뛰었어용.", event.errandId);
  }

  // ---------------------------------------------------------------- 멈추기, 읽기

  /**
   * 구독을 그만둔다: 남은 회차를 지우고(상태 `ended`, 다음 시각 없음), 아직 안 누른 회차는 건너뛴다. 서비스 기간 한도를 0으로 낮추는 서명은 선택이라 여기서 청하지 않는다
   * (끄기만으로도 결제는 안 나간다, subscription.md). 두 번 불러도 같다.
   */
  async cancel(userId: string, subscriptionId: string): Promise<SubscriptionView> {
    const sub = await this.mustOwn(userId, subscriptionId);
    if (sub.status !== "ended") {
      await this.repo.end(sub.id);
      const open = await this.repo.openRoundErrand(sub.id);
      if (open !== undefined) await this.errandActions.expireRound(open);
    }
    return this.view(await this.mustOwn(userId, subscriptionId));
  }

  /**
   * 그만두기 확인 카드 (카드만, 아무것도 그만두지 않는다). 확인 토큰은 구독을 시작한 심부름과 이 구독에 묶인다.
   * 이미 그만둔 구독이나 시작 심부름이 없는 구독은 카드를 만들지 않는다.
   */
  async cancelPrepare(userId: string, subscriptionId: string): Promise<{ card: ConfirmCard }> {
    const sub = await this.mustOwn(userId, subscriptionId);
    if (sub.status === "ended") throw new AppError("VALIDATION", "이미 그만둔 구독이다");
    if (sub.startErrandId === null) throw new AppError("VALIDATION", "시작 카드가 없는 구독은 확인 카드를 만들 수 없다");
    const view = this.view(sub);
    return { card: await this.cards.subscriptionCancel({ userId, startErrandId: sub.startErrandId, subscriptionId: sub.id, label: view.label, nextAtMs: view.nextAtMs }) };
  }

  /** 카드의 확인 토큰을 낸 뒤에만 그만둔다 (토큰은 한 번만 쓰이고 구독과 시작 심부름, 사용자가 맞아야 한다). */
  async cancelConfirmed(userId: string, subscriptionId: string, consentToken: string): Promise<SubscriptionView> {
    const sub = await this.mustOwn(userId, subscriptionId);
    if (sub.startErrandId === null) throw new AppError("VALIDATION", "시작 카드가 없는 구독은 이 길로 그만둘 수 없다");
    try {
      await this.consent.consume(consentToken, { userId, errandId: sub.startErrandId, payloadHash: this.cards.subscriptionCancelPayloadHash(sub.startErrandId, sub.id), action: "cancel" });
    } catch (e) {
      // 같은 토큰으로 다시 부르면 같은 결과를 돌려준다. 토큰의 묶임(사용자, 심부름, 해시)은 consume이 먼저 검사하고서 CONSENT_USED를 던진다.
      // 첫 호출에서 consume만 끝나고 그만두기가 실패했어도 같은 토큰의 재시도가 그만두기를 끝낸다 (cancel은 멱등).
      if (!(e instanceof AppError && e.code === "CONSENT_USED")) throw e;
    }
    return await this.cancel(userId, subscriptionId);
  }

  async list(userId: string): Promise<SubscriptionView[]> {
    return (await this.repo.listOfUser(userId)).map((s) => this.view(s));
  }

  /** 다음 회차 시각 (perms가 읽는다). 없으면 null. */
  async nextChargeAt(userId: string, serviceId: string): Promise<number | null> {
    return (await this.repo.nextOfService(userId, serviceId))?.getTime() ?? null;
  }

  @OnEvent(EVENTS.accountDeleted)
  async onAccountDeleted(event: AccountDeletedEvent): Promise<void> {
    await this.repo.removeAllOf(event.userId);
  }

  // ---------------------------------------------------------------- 도우미

  private async mustOwn(userId: string, subscriptionId: string): Promise<SubscriptionRow> {
    const row = /^[0-9a-f-]{36}$/i.test(subscriptionId) ? await this.repo.find(subscriptionId) : undefined;
    if (row === undefined || row.userId !== userId) throw new AppError("NOT_FOUND", "구독이 없다");
    return row;
  }

  private view(row: SubscriptionRow): SubscriptionView {
    const plan: SubscriptionPlan = SubscriptionPlanSchema.parse(row.planJson);
    return { id: row.id, serviceId: row.serviceId, status: row.status as SubscriptionView["status"], nextAtMs: row.nextAt?.getTime() ?? null, remaining: row.remaining, label: plan.label };
  }

  private async pushTitle(userId: string): Promise<string> {
    return (await this.users.get(userId)).yongiName ?? "용이";
  }

  private async say(userId: string, text: string, errandId?: string): Promise<void> {
    await this.events.emitAsync(EVENTS.chatPublish, { userId, event: { type: "say", messageId: uuidv7(), text, ...(errandId === undefined ? {} : { errandId }) } } satisfies ChatPublishEvent);
  }
}
