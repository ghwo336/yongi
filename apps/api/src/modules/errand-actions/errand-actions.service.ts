import type { OnModuleInit } from "@nestjs/common";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { EventEmitter2, OnEvent } from "@nestjs/event-emitter";
import type { Address, AppErrorCode, ChatEvent, ConfirmCard, ConfirmResponse, ErrandKind, ErrandView, SignStep } from "@yongi/shared";
import { AppError, ConfirmCardSchema, errandRefToBytes32 } from "@yongi/shared";
import type { Hex } from "viem";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { EVENTS } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { JOB_CHAIN_LOG } from "../../common/job-names";
import type { ChatPublishEvent, PermsChangedEvent, WalletFundedEvent } from "../../common/events";
import { CallsService } from "../calls/calls.service";
import { CardsService } from "../cards/cards.service";
import { StoredQuoteSchema } from "../cards/errand-record";
import type { ErrandRecord, StoredQuote } from "../cards/errand-record";
import { REFUND_LATE_TEXT, SHOP_REJECTED_RESERVATION_TEXT, SHOP_REJECTED_TEXT } from "../cards/live-card";
import { ConnectorsService } from "../connectors/connectors.service";
import { ConsentService } from "../consent/consent.service";
import { ErrandsService } from "../errands/errands.service";
import { JobsService } from "../jobs/jobs.service";
import { MarketService } from "../market/market.service";
import { NotificationsService } from "../notifications/notifications.service";
import { PaymentService } from "../payment/payment.service";
import type { JudgeInput, Judgement, PayInput } from "../payment/payment.service";
import { UsersService } from "../users/users.service";
import type { ConnectorCalls, PortQuote, PortStatus } from "./connector-port";

/** 돈이 나가는 심부름 종류 (확인 카드 하나가 결제 하나). 중고 구매(buy)는 market이 맡는다. */
const PAYMENT_KINDS: readonly ErrandKind[] = ["order", "reservation", "subscription_charge", "train"];
/** 사용자가 카드에서 그만둘 수 있는 상태 (이동표 `declined`). */
const DECLINABLE = ["draft", "needs_info", "planning", "awaiting_confirm", "blocked", "failed"] as const;

export const JOB_STATUS_POLL = "errand.status_poll";
export const JOB_REFUND_WATCH = "errand.refund_watch";
/** 서명 요청 기한이 지난 뒤(또는 승인 뒤 체인에 안 보일 때) 판정을 한 번 더 한다: 서명 중으로 영원히 남지 않게. */
export const JOB_SIGN_WATCH = "errand.sign_watch";
/** 접수 중(placing)에서 멈춘 심부름을 이어서 접수한다 (접수는 같은 errandRef로 다시 불러도 연결이 첫 결과를 준다). */
export const JOB_PLACE_RECOVER = "errand.place_recover";
/** 예약 보류 시각(10분)이 지난 뒤 결제 전이면 보류를 놓는다. */
export const JOB_HOLD_EXPIRE = "errand.hold_expire";
const SIGN_WATCH_EVERY_MS = 30_000;
const SIGN_WATCH_MAX = 20;
const PLACE_RECOVER_AFTER_MS = 60_000;
const CHAIN_LOG_RECHECK_EVERY_MS = 30_000;
const CHAIN_LOG_RECHECK_MAX = 10;
/** 환불 확인을 이 간격으로 다시 본다. 인덱서가 로그를 읽으면 같은 판정이 한 번 더 일어나므로 이 횟수 뒤에는 인덱서에 맡긴다. */
const REFUND_WATCH_EVERY_MS = 10_000;
const REFUND_WATCH_MAX = 30;

type ChainLogPayload = { errandId: string; kind: "paid" | "refunded"; attempt?: number };
type StatusPollPayload = { errandId: string };
type RefundReason = "user" | "shop_rejected" | "place_failed" | "orphan";
/** `requested`: 연결이 환불 요청을 받았나. 못 받았으면 확인할 때마다 요청을 다시 한다 (환불 요청이지 결제가 아니다). */
type RefundWatchPayload = { errandId: string; attempt: number; reason: RefundReason; requested?: boolean };
type SignWatchPayload = { errandId: string; attempt: number };
type PlaceRecoverPayload = { errandId: string };
type HoldExpirePayload = { errandId: string; expiresAtMs: number };

/** 가격이 바뀌었을 때 말 (errors.md QUOTE_CHANGED, order.md 예외 표). */
const PRICE_CHANGED_TEXT = "가격이 바뀌었어용";
/** 보류가 끝나 다시 잡을 때 말 (reservation.md 예외 표). */
const RESERVATION_RECHECK_TEXT = "자리를 다시 확인할게용";

export type DraftInput = {
  userId: string;
  kind: ErrandKind;
  serviceId: string;
  quote: StoredQuote;
  parentId?: string;
};

/**
 * 심부름에 대한 사용자 행동의 순서 (errand-actions.md, payment-flow.md): 확인, 서명 지시, 판정, 결제 뒤 접수, 진행, 환불, 거절, 취소.
 * 결제와 전화는 이 모듈의 confirm에서만 시작한다. 서버는 서명도 전송도 하지 않는다 (지갑 서명은 사용자, 환불은 서비스 정산 키).
 * 결제는 자동으로 다시 시도하지 않는다: 같은 errandRef로 사람이 다시 누를 때만 다시 한다 (CLAUDE.md 9).
 */
@Injectable()
export class ErrandActionsService implements OnModuleInit {
  private readonly logger = new Logger("ErrandActions");

  constructor(
    @Inject(ErrandsService) protected readonly errands: ErrandsService,
    @Inject(CardsService) protected readonly cards: CardsService,
    @Inject(ConsentService) protected readonly consent: ConsentService,
    @Inject(PaymentService) protected readonly payment: PaymentService,
    @Inject(CallsService) protected readonly calls: CallsService,
    @Inject(ConnectorsService) protected readonly connectors: ConnectorsService,
    @Inject(UsersService) protected readonly users: UsersService,
    @Inject(NotificationsService) protected readonly notifications: NotificationsService,
    @Inject(JobsService) protected readonly jobs: JobsService,
    @Inject(MarketService) protected readonly market: MarketService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  onModuleInit(): void {
    // 접수(place)나 환불 요청으로 이어질 수 있는 작업은 자동 재시도하지 않는다 (retryLimit 0): 같은 일이 두 번 일어나지 않게 하고,
    // 다시 볼 일은 작업이 스스로 다음 번을 건다 (확인 작업들) 또는 사람이 본다 (운영 알림). 실패는 알림만 남기고 던지지 않는다.
    const once = <P>(name: string, run: (p: P) => Promise<void>) => async (p: P): Promise<void> => {
      try {
        await run(p);
      } catch (e) {
        this.alert(name + " 작업이 실패했다: " + (e instanceof Error ? e.message : String(e)));
      }
    };
    const opts = { retryLimit: 0 };
    this.jobs.register<ChainLogPayload>(JOB_CHAIN_LOG, once(JOB_CHAIN_LOG, (p) => this.onChainLog(p.errandId, p.kind, p.attempt ?? 0)), opts);
    this.jobs.register<StatusPollPayload>(JOB_STATUS_POLL, once(JOB_STATUS_POLL, (p) => this.pollStatus(p.errandId)), opts);
    this.jobs.register<RefundWatchPayload>(JOB_REFUND_WATCH, once(JOB_REFUND_WATCH, (p) => this.watchRefund(p.errandId, p.attempt, p.reason, p.requested ?? true)), opts);
    this.jobs.register<SignWatchPayload>(JOB_SIGN_WATCH, once(JOB_SIGN_WATCH, (p) => this.watchSigning(p.errandId, p.attempt)), opts);
    this.jobs.register<PlaceRecoverPayload>(JOB_PLACE_RECOVER, once(JOB_PLACE_RECOVER, (p) => this.recoverPlacing(p.errandId)), opts);
    this.jobs.register<HoldExpirePayload>(JOB_HOLD_EXPIRE, once(JOB_HOLD_EXPIRE, (p) => this.expireHold(p.errandId, p.expiresAtMs)), opts);
  }

  // ---------------------------------------------------------------- 초안

  /** 심부름 만들기 + 확인 카드 (agent, 구독, 제안이 부른다). 카드는 호출한 쪽이 대화에 싣는다. */
  async draft(input: DraftInput): Promise<{ errand: ErrandRecord; card: ConfirmCard }> {
    if (!PAYMENT_KINDS.includes(input.kind)) throw new AppError("VALIDATION", "이 종류의 초안은 아직 이 길이 없다: " + input.kind);
    if (await this.users.isServerPaused(input.userId)) throw new AppError("SERVICE_UNAVAILABLE", "서버 멈춤이라 카드를 만들지 않는다");
    // 0원은 결제하지 않는다: ErrandRouter가 0원 pay를 되돌린다 (BadAmount). 보증금 0원 예약은 호재 님 결정(Q-69) 전까지 거절한다
    if (BigInt(input.quote.amountAokrw) <= 0n) throw new AppError("VALIDATION", "0원은 결제할 수 없다 (보증금 0원 예약은 아직 열리지 않았다, Q-69)", { field: "amountAokrw" });
    let quote = input.quote;
    if (input.kind === "reservation") quote = await this.withRefundDeadline(input.userId, input.serviceId, quote);
    const created = await this.errands.create({
      userId: input.userId,
      kind: input.kind,
      serviceId: input.serviceId,
      amountAokrw: BigInt(quote.amountAokrw),
      quote,
      ...(input.parentId === undefined ? {} : { parentId: input.parentId }),
    });
    await this.errands.applyEvent(created.id, { type: "planning_started", source: "server" });
    if (input.kind === "reservation") {
      // 카드를 내기 전에 자리를 잡아 둔다 (10분 보류). 자리가 없거나 전화로 확인해야 하는 곳이면 카드를 내지 않고 실패로 둔다
      try {
        await this.holdSeat(await this.mustGet(created.id), quote);
      } catch (e) {
        await this.errands.applyEvent(created.id, { type: "failed", source: "server", code: codeOf(e) });
        throw e;
      }
    }
    const card = await this.issueCard(created.id);
    return { errand: await this.mustGet(created.id), card };
  }

  // ---------------------------------------------------------------- 확인 (결제의 유일한 입구)

  /**
   * `POST /errands/:id/confirm`. 순서: 확인 토큰 -> 견적 다시 확인 -> 잔액, dry run (한 번에 서명 지시 전) -> 서명 지시.
   * 같은 토큰으로 다시 누르면 첫 결과를 다시 준다 (서명 지시, 막힘, 한도 정하기). 한도 0인 서비스는 `grant`, 막히면 막힘 카드를 함께 준다.
   *
   * 토큰은 검사에서 먼저 "사용됨"으로 만든다 (payment-flow.md는 사전 검사 통과 뒤라고 쓴다). 이유: 두 번 동시에 누를 때 둘 다 검사를 통과해 서명 요청 둘이 열리지 않게
   * 한 번에 한 쪽만 이기게 하는 것은 토큰 행 잠금 하나뿐이다. 대신 사전 검사에서 막히거나 서버가 실패해도 토큰은 쓰였으므로, 같은 토큰으로 다시 누르면 검사를 처음부터 다시 한다
   * (`replayConfirm`: 쓴 토큰이 검사를 건너뛰는 길은 없다). 막힘은 `resume`으로, 만료는 새 카드로 새 토큰을 받는다.
   */
  async confirm(userId: string, errandId: string, body: { consentToken: string }): Promise<ConfirmResponse> {
    const errand = await this.errands.get(userId, errandId);
    // 전화는 calls가 확인 토큰 검사, 상태 사건, 막힘 카드, 미뤄 걸기까지 맡는다: 결과를 그대로 돌려준다 (여기서 consent_used를 적용하지 않는다)
    if (errand.kind === "call_shop" || errand.kind === "call_refund") return this.calls.confirmAndStart(userId, errandId, body);
    const quote = this.payableQuote(errand);
    if (await this.users.isServerPaused(userId)) throw new AppError("SERVICE_UNAVAILABLE", "서버 멈춤이라 결제를 시작하지 않는다");
    if (errand.status !== "awaiting_confirm" && errand.status !== "running" && errand.status !== "failed" && errand.status !== "blocked") throw new AppError("CONSENT_INVALID", "지금은 확인할 수 없는 상태다");

    try {
      await this.consent.consume(body.consentToken, { userId, errandId, payloadHash: this.cards.payloadHash(errand, "pay"), action: "pay" });
    } catch (e) {
      if (e instanceof AppError && e.code === "CONSENT_USED") return this.replayConfirm(errand, quote);
      if (e instanceof AppError && e.code === "CONSENT_EXPIRED" && (errand.status === "awaiting_confirm" || errand.status === "failed")) return this.freshCard(errand, quote, null, "expired");
      throw e;
    }
    // 토큰이 이번에 쓰였다. 상태가 awaiting_confirm이 아니면 쓰이지 않은 토큰이 아직 살아 있던 이상한 경우다.
    if (errand.status !== "awaiting_confirm") throw new AppError("CONSENT_INVALID", "지금은 확인할 수 없는 상태다");

    try {
      return await this.confirmPay(errand, quote);
    } catch (e) {
      if (e instanceof AppError && (e.code.startsWith("POUCHI_") || e.code === "SERVICE_UNAVAILABLE")) throw e;
      // 토큰은 이미 쓰였다. 서버 쪽 일시 실패면 새 카드를 내서 사람이 다시 누를 수 있게 한다 (자동 재시도는 없다).
      this.logger.error("confirm 도중 실패 (심부름 " + errand.id + "): " + (e instanceof Error ? e.message : String(e)));
      const current = await this.mustGet(errand.id);
      if (current.status === "awaiting_confirm") await this.issueCard(current.id).catch(() => undefined);
      throw e;
    }
  }

  /**
   * 견적 다시 확인, 잔액, dry run, 서명 지시 (확인 토큰 검사는 이미 끝났다). 심부름은 `awaiting_confirm`이거나, 서명을 취소한 뒤 같은 카드를 다시 누른 `failed`다.
   */
  private async confirmPay(errand: ErrandRecord, stored: StoredQuote): Promise<ConfirmResponse> {
    const calls = this.connectorCalls();
    const serviceId = errand.serviceId ?? "";
    // 2. 견적 다시 확인: 금액과 줄이 같으면 카드의 견적과 해시를 그대로 쓴다 (사용자가 서명할 해시는 카드의 것이다).
    //    연결의 견적 해시에는 만료 시각이 들어 있어 다시 불러올 때마다 달라진다: 해시로 견주면 늘 새 카드가 된다.
    let fresh: PortQuote;
    try {
      fresh = await calls.quote(errand.userId, serviceId, stored.searchOfferRef ?? stored.offerRef ?? "", stored.quoteParams ?? {});
    } catch (e) {
      return this.quoteFailed(errand, stored, e);
    }
    if (!sameOffer(fresh, stored)) return this.freshCard(errand, stored, fresh, "price");
    // 예약은 자리가 잡혀 있어야 한다: 보류가 끝났으면 다시 잡는다 (사람이 다시 누른 때). 자리가 없으면 막힘
    try {
      await this.holdSeat(errand, stored);
    } catch (e) {
      return this.quoteFailed(errand, stored, e);
    }
    // 3, 4. 잔액, dry run
    const wallet = await this.users.walletOf(errand.userId);
    const pay = this.payInput(errand, stored, wallet);
    const pre = await this.payment.preflight(pay);
    if (!pre.ok) {
      if (pre.needsGrant === true) return { next: "grant", serviceId };
      // 체인에 이 심부름의 결제가 이미 있다: 막힘이 아니라 판정으로 넘어간다 (errors.md CHAIN_DUPLICATE_ERRAND)
      if (pre.code === "CHAIN_DUPLICATE_ERRAND") return this.settleExisting(errand, stored, wallet);
      return this.blocked(errand, pre.code, pre.blockedContext);
    }
    // 서명 지시: 심부름은 running.signing
    await this.toRunning(errand);
    return { next: "sign", step: await this.signStep(errand, stored, pay, wallet) };
  }

  /** 견적 다시 확인이 오류일 때 (errors.md 연결 오류, _index.md 이동표): 가격 바뀜은 새 카드, 매진과 없어짐은 막힘, 연결 실패는 `failed`(사람이 다시 누른다). */
  private async quoteFailed(errand: ErrandRecord, stored: StoredQuote, e: unknown): Promise<ConfirmResponse> {
    const code = codeOf(e);
    if (code === "QUOTE_CHANGED") return this.freshCard(errand, stored, null, "price");
    if (code === "OFFER_SOLD_OUT" || code === "OFFER_NOT_FOUND" || code === "CONNECTION_EXPIRED") return this.blocked(errand, code);
    await this.toRunning(errand);
    await this.errands.applyEvent(errand.id, { type: "failed", source: "server", code });
    throw e instanceof AppError ? e : new AppError(code, "견적을 다시 확인하지 못했다");
  }

  /** 체인에 이미 결제가 있는 심부름의 확인 (dry run이 ErrandExists로 되돌려진 경우): 같은 판정으로 상태를 맞춘다. 새 서명도 새 결제도 만들지 않는다. */
  private async settleExisting(errand: ErrandRecord, stored: StoredQuote, wallet: Address): Promise<ConfirmResponse> {
    await this.toRunning(errand);
    const current = await this.mustGet(errand.id);
    const judged = await this.payment.judge(this.judgeInput(current, stored, wallet));
    await this.applyJudgement(current, stored, wallet, judged, false);
    return { next: "done" };
  }

  /**
   * 같은 토큰으로 다시 누름: 첫 결과를 다시 만든다. 쓴 토큰이 검사를 건너뛰지는 않는다: 상태에 따라 판정(체인 읽기)이나 견적, 잔액, dry run을 처음부터 다시 한다.
   * - `awaiting_confirm`: 카드가 아직 안 풀렸다 (한도 정하기를 받았거나, 새 카드로 바뀌었다). 검사를 다시 한다 (카드가 바뀌었으면 새 카드).
   * - `running`: 판정을 먼저 본다 (그 사이 결제됐을 수 있다). 아직 모르면 같은 서명 요청을 주고, 요청이 거절, 기한 지남으로 죽었으면 새 요청을 만든다 (사람이 다시 누른 때만).
   * - `failed`: 판정, 그다음 검사를 다시 하고 같은 키로 서명 지시.
   * - `blocked`: 막힘이 아직이면 같은 막힘 카드를, 풀렸으면 새 확인 카드를 준다.
   */
  private async replayConfirm(errand: ErrandRecord, stored: StoredQuote): Promise<ConfirmResponse> {
    switch (errand.status) {
      case "awaiting_confirm":
        // 쓴 토큰이 있는데 확인 기다림: 살아 있는 새 토큰이 있으면 카드가 이미 바뀐 것이다. 첫 결과는 그 카드다: 마지막으로 낸 카드를 그대로 돌려준다 (새 카드를 또 내지 않는다)
        if (await this.consent.hasLive(errand.id, "pay")) {
          const last = ConfirmCardSchema.safeParse(errand.lastCard);
          if (last.success && last.data.consentToken !== undefined) return { next: "new_card", card: last.data };
          return this.freshCard(errand, stored, null, "expired");
        }
        return this.confirmPay(errand, stored);
      case "running":
      case "failed": {
        const wallet = await this.users.walletOf(errand.userId);
        const judged = await this.payment.judge(this.judgeInput(errand, stored, wallet));
        if (judged.outcome !== "unknown") await this.applyJudgement(errand, stored, wallet, judged, false);
        const now = await this.mustGet(errand.id);
        if (now.status === "waiting_external" || now.status === "done" || now.status === "blocked" || now.status === "cancelled") return this.replayAfterSettled(now, stored);
        if (now.status === "failed") return this.confirmPay(now, stored);
        // 아직 모른다 (running): 같은 서명 요청, 죽은 요청이면 새 요청
        return { next: "sign", step: await this.signStep(now, stored, this.payInput(now, stored, wallet), wallet) };
      }
      case "blocked":
        return this.replayAfterSettled(errand, stored);
      default:
        return { next: "done" };
    }
  }

  /** 판정이 끝나 상태가 옮겨진 뒤 같은 토큰의 응답. 막힘은 같은 막힘 카드(이제 풀렸으면 새 확인 카드), 나머지는 돈 없는 완료. */
  private async replayAfterSettled(errand: ErrandRecord, stored: StoredQuote): Promise<ConfirmResponse> {
    if (errand.status !== "blocked") return { next: "done" };
    const wallet = await this.users.walletOf(errand.userId);
    const pre = await this.payment.preflight(this.payInput(errand, stored, wallet));
    if (pre.ok) return this.freshCard(errand, stored, null, "expired");
    if (pre.needsGrant === true) return { next: "grant", serviceId: errand.serviceId ?? "" };
    const card = await this.cards.blocked(errand, pre.code, pre.blockedContext);
    return { next: "blocked", code: pre.code, ...(errand.serviceId === null ? {} : { serviceId: errand.serviceId }), card };
  }

  /** 서명 요청을 만들고(같은 errandRef는 같은 요청, 죽은 요청은 새 요청) 요청 id를 심부름에 남기고, 진행 카드를 대화에 싣는다. 서명 요청을 못 만들면 실패 사건. */
  private async signStep(errand: ErrandRecord, stored: StoredQuote, pay: PayInput, wallet: Address): Promise<SignStep> {
    let step: SignStep;
    try {
      step = await this.payment.buildPaySign({ ...pay, title: stored.what ?? stored.title, payeeLabel: stored.payeeLabel ?? stored.serviceName, what: stored.what ?? stored.title, ...(await this.signTarget(errand.userId)) });
    } catch (e) {
      // 서명 요청을 못 만들었다: 지갑 창은 열리지 않는다. 실패로 두고(자동 재시도 없음) 같은 카드를 사람이 다시 누르게 한다
      if ((await this.mustGet(errand.id)).status === "running") await this.errands.applyEvent(errand.id, { type: "failed", source: "server", code: codeOf(e) });
      throw e;
    }
    if (step.sign.mode === "request") {
      await this.errands.setSignRequest(errand.id, step.sign.requestId);
      // 기한이 지나도록 아무도 승인하지 않으면 판정이 실패로 옮긴다 (이 작업이 없으면 앱이 사라진 심부름이 서명 중으로 남는다)
      await this.jobs.enqueue(JOB_SIGN_WATCH, errand.id + ":" + step.sign.expiresAtMs, { errandId: errand.id, attempt: 0 } satisfies SignWatchPayload, new Date(step.sign.expiresAtMs + 1_000));
    }
    await this.publish(errand.userId, { type: "live_card", live: this.cards.live(await this.mustGet(errand.id), "paying", null, await this.liveExtras(errand, wallet)) });
    return step;
  }

  /** 서명 요청을 받을 파우치 지갑 id와 앱 ID. 앱 ID는 로그인 때 저장한 값이라 없을 수 있다 (목 파우치). */
  private async signTarget(userId: string): Promise<{ walletId: string; appId?: string }> {
    const walletId = await this.users.pouchiWalletIdOf(userId);
    const appId = await (this.users as Partial<Pick<UsersService, "pouchiAppIdOf">>).pouchiAppIdOf?.(userId);
    return { walletId, ...(appId === undefined ? {} : { appId }) };
  }

  // ---------------------------------------------------------------- 예약: 자리 보류, 환불 기한

  /**
   * 예약 견적에 환불 기한을 붙인다 (연결의 견적 취소 정책, 방문 24시간 전). 견적을 한 번 더 불러 읽기만 한다 (해시와 금액은 카드의 것 그대로).
   * 못 읽으면 기한 없이 둔다 (취소 시트가 기한 안내를 못 할 뿐 돈의 규칙은 연결과 컨트랙트가 정한다).
   */
  private async withRefundDeadline(userId: string, serviceId: string, stored: StoredQuote): Promise<StoredQuote> {
    if (stored.refundDeadlineMs !== undefined || stored.quoteParams === undefined) return stored;
    try {
      const q = await this.connectorCalls().quote(userId, serviceId, stored.searchOfferRef ?? stored.offerRef ?? "", stored.quoteParams);
      const until = q.cancelPolicy?.refundableUntilMs;
      return until === null || until === undefined ? stored : { ...stored, refundDeadlineMs: until };
    } catch {
      return stored;
    }
  }

  /**
   * 예약 자리를 잡아 둔다 (결제 전, 10분). 같은 심부름과 견적은 같은 보류고, 놓은 보류는 새로 잡는다 (사람이 다시 누를 때).
   * 보류가 끝나는 시각에 `errand.hold_expire`가 건다: 아직 결제 전이면 보류를 놓는다.
   */
  private async holdSeat(errand: ErrandRecord, stored: StoredQuote): Promise<void> {
    if (errand.kind !== "reservation") return;
    const hold = await this.connectorCalls().hold(errand.userId, errand.serviceId ?? "", errand.id, this.portQuote(stored));
    await this.jobs.enqueue(JOB_HOLD_EXPIRE, errand.id + ":" + hold.expiresAtMs, { errandId: errand.id, expiresAtMs: hold.expiresAtMs } satisfies HoldExpirePayload, new Date(hold.expiresAtMs));
  }

  /**
   * `errand.hold_expire` 작업: 보류 시각이 지났는데 결제 전이면(카드를 안 누름, 막힘, 서명 전 실패) 보류를 놓는다 (연결 `cancel`, 돌려줄 돈 없음).
   * 결제 중이거나 결제된 심부름은 건드리지 않는다. 그 사이 다시 잡은 보류(더 늦은 만료)도 놓지 않는다. 사람이 다시 누르면 새로 잡는다 (confirm, 새 카드).
   */
  async expireHold(errandId: string, expiresAtMs: number): Promise<void> {
    const errand = await this.errands.find(errandId);
    if (errand === null || errand.kind !== "reservation") return;
    if (errand.status !== "awaiting_confirm" && errand.status !== "blocked" && errand.status !== "failed" && errand.status !== "planning") return;
    const calls = this.connectorCalls();
    const now = await calls.status(errand.userId, errand.serviceId ?? "", errand.id).catch(() => undefined);
    if (now === undefined || now.substep === undefined) return; // 이미 놓였다
    if (now.nextStepAtMs !== undefined && now.nextStepAtMs > expiresAtMs) return; // 더 늦게 다시 잡은 보류다
    try {
      await calls.cancel(errand.userId, errand.serviceId ?? "", errand.id);
    } catch (e) {
      this.alert("자리 보류를 놓지 못했다 (심부름 " + errand.id + "): " + codeOf(e));
    }
  }

  /** 예약 진행 카드의 "마루 체인: 한 번에 쓸 돈 ... 안이에요" 줄에 쓰는 체인 값 (읽은 것만). */
  private async liveExtras(errand: ErrandRecord, wallet?: Address): Promise<{ perTxLimitAokrw?: bigint }> {
    if (errand.kind !== "reservation") return {};
    const perTx = await this.payment.perTxLimit(wallet ?? (await this.users.walletOf(errand.userId)), errand.serviceId ?? "");
    return perTx > 0n ? { perTxLimitAokrw: perTx } : {};
  }

  /** 서명 지시로 넘어가는 사건 (`consent_used`): 확인 기다림, 또는 실패한 카드를 다시 누름. 이미 running이면 그대로. */
  private async toRunning(errand: ErrandRecord): Promise<void> {
    if (errand.status === "awaiting_confirm" || errand.status === "failed") await this.errands.applyEvent(errand.id, { type: "consent_used", source: "user", substep: "signing" });
  }

  // ---------------------------------------------------------------- 서명 결과 (판정)

  /**
   * `POST /errands/:id/confirm/complete`. 앱이 준 해시와 핸들은 찾는 길일 뿐이고 판정은 체인 영수증과 로그로만 한다.
   * 결과가 아직 모르면 상태를 그대로 둔다 ("확인하는 중"): 새 결제를 만들지 않는다.
   */
  async complete(userId: string, errandId: string, body: { result: { resultHandle?: string; txHash?: string } }): Promise<{ errand: ErrandView }> {
    const errand = await this.errands.get(userId, errandId);
    const stored = this.payableQuote(errand);
    if (errand.status === "awaiting_confirm") throw new AppError("VALIDATION", "아직 서명 전이다");
    if (errand.status === "running" || errand.status === "failed") {
      const wallet = await this.users.walletOf(userId);
      const judged = await this.payment.judge({
        ...this.judgeInput(errand, stored, wallet),
        ...(body.result.resultHandle === undefined ? {} : { resultHandle: body.result.resultHandle }),
        ...(body.result.txHash === undefined ? {} : { txHash: body.result.txHash }),
      });
      await this.applyJudgement(errand, stored, wallet, judged, body.result.txHash !== undefined || body.result.resultHandle !== undefined);
    }
    return { errand: this.cards.view(await this.mustGet(errandId)) };
  }

  /** 판정 결과를 상태에 옮긴다 (complete와 체인 로그 작업이 같이 쓴다). 같은 로그는 errands가 한 번만 적용한다. */
  private async applyJudgement(errand: ErrandRecord, stored: StoredQuote, wallet: Address, judged: Judgement, reported: boolean): Promise<void> {
    if (judged.outcome === "confirmed") {
      const applied = await this.errands.applyEvent(errand.id, {
        type: "paid",
        source: "chain",
        txHash: judged.txHash,
        logIndex: judged.logIndex,
        payload: { paidAtMs: judged.paidAtMs, blockNumber: judged.blockNumber.toString() },
      });
      await this.afterPaid(await this.mustGet(errand.id), stored, wallet, judged, applied.applied);
    } else if (judged.outcome === "failed") {
      if (errand.status === "running") await this.errands.applyEvent(errand.id, { type: "failed", source: "server", code: judged.code });
    } else if (judged.outcome === "reverted") {
      // 서명은 됐는데 지갑의 호출이 되돌려졌다: 돈은 안 나갔다. 이동표: 서명 뒤 체인 되돌림은 blocked (이유 카드)
      if (errand.status === "running") {
        this.logger.warn("서명 뒤 체인이 되돌렸다 (심부름 " + errand.id + "): " + judged.code);
        await this.blocked(errand, judged.code, judged.blockedContext);
      }
    } else if (reported && errand.status === "running" && errand.substep !== "submitted") {
      await this.errands.applyEvent(errand.id, { type: "progressed", source: "server", substep: "submitted" });
    }
  }

  /**
   * 결제가 확인된 뒤 한 번만: 영수증을 남기고, 구독 회차가 아니면 연결에 접수(`place`)하고, 진행 카드를 낸다.
   * 접수는 세부 단계 자리를 먼저 잡은 쪽만 한다 (complete와 체인 로그 작업이 동시에 와도 한 번).
   * 접수가 실패하면 환불 길로 간다: 돈이 이미 나갔다 (stop-and-refund.md).
   */
  private async afterPaid(errand: ErrandRecord, stored: StoredQuote, wallet: Address, judged: Extract<Judgement, { outcome: "confirmed" }>, firstApply: boolean): Promise<void> {
    await this.saveReceipt(errand, stored, wallet, judged);
    if (errand.status === "done") {
      if (firstApply) await this.finish(errand);
      return;
    }
    if (errand.status !== "waiting_external" || !(await this.errands.claimPlacement(errand.id))) return;
    // 접수 도중 프로세스가 죽어도 심부름이 접수 중으로 영원히 남지 않게 이어받는 작업을 건다
    await this.jobs.enqueue(JOB_PLACE_RECOVER, errand.id, { errandId: errand.id } satisfies PlaceRecoverPayload, new Date(this.clock.nowMs() + PLACE_RECOVER_AFTER_MS));
    await this.placeAfterPayment(errand, stored, wallet, judged);
  }

  /** 연결에 접수하고 결과에 따라 진행한다. 실패하면 환불 길. 같은 errandRef로 다시 불러도 연결이 첫 결과를 준다. */
  private async placeAfterPayment(errand: ErrandRecord, stored: StoredQuote, wallet: Address, judged: Extract<Judgement, { outcome: "confirmed" }>): Promise<void> {
    let placement;
    try {
      placement = await this.connectorCalls().place(errand.userId, errand.serviceId ?? "", errand.id, this.portQuote(stored), {
        errandRef: errand.id,
        txHash: judged.txHash,
        logIndex: judged.logIndex,
        payer: wallet,
        amountAokrw: BigInt(stored.amountAokrw),
        quoteHash: stored.quoteHash as Hex,
        paidAtMs: judged.paidAtMs,
      });
    } catch (e) {
      this.alert("결제 뒤 접수에 실패해 환불로 간다 (심부름 " + errand.id + "): " + codeOf(e));
      await this.startRefund(await this.mustGet(errand.id), "place_failed");
      return;
    }
    await this.errands.applyEvent(errand.id, { type: "progressed", source: "server", substep: placement.substep ?? "placed", payload: { externalRef: placement.externalRef } });
    await this.afterStatus(await this.mustGet(errand.id), placement);
  }

  /** `errand.place_recover` 작업: 접수 중에서 멈춘 심부름을 이어서 접수한다 (판정을 다시 읽어 증거를 만든다). */
  async recoverPlacing(errandId: string): Promise<void> {
    const errand = await this.errands.find(errandId);
    if (errand === null || errand.status !== "waiting_external" || errand.substep !== "placing") return;
    // 처음 접수가 아직 진행 중일 수 있다 (연결 호출은 8초까지): 잡은 지 충분히 지난 것만, 한 쪽만 이어받는다
    if (!(await this.errands.reclaimPlacement(errandId, new Date(this.clock.nowMs() - PLACE_RECOVER_AFTER_MS)))) {
      await this.jobs.enqueue(JOB_PLACE_RECOVER, errandId + ":" + this.clock.nowMs(), { errandId } satisfies PlaceRecoverPayload, new Date(this.clock.nowMs() + PLACE_RECOVER_AFTER_MS));
      return;
    }
    const stored = this.payableQuote(errand);
    const wallet = await this.users.walletOf(errand.userId);
    const judged = await this.payment.judge(this.judgeInput(errand, stored, wallet));
    if (judged.outcome !== "confirmed") {
      this.alert("접수 중에서 멈춘 심부름의 결제를 다시 확인하지 못했다 (심부름 " + errand.id + "): 사람이 본다");
      return;
    }
    await this.placeAfterPayment(errand, stored, wallet, judged);
  }

  /** `errand.sign_watch` 작업: 서명 요청 기한이 지난 뒤 판정. 거절, 기한 지남은 실패로, 되돌림은 막힘으로 옮기고, 아직 모르면 잠시 뒤 다시 본다 (읽기만). */
  async watchSigning(errandId: string, attempt: number): Promise<void> {
    const errand = await this.errands.find(errandId);
    if (errand === null || errand.status !== "running") return;
    const stored = this.payableQuote(errand);
    const wallet = await this.users.walletOf(errand.userId);
    const judged = await this.payment.judge(this.judgeInput(errand, stored, wallet));
    if (judged.outcome === "unknown") {
      if (attempt < SIGN_WATCH_MAX) {
        await this.jobs.enqueue(JOB_SIGN_WATCH, errand.id + ":w" + (attempt + 1), { errandId: errand.id, attempt: attempt + 1 } satisfies SignWatchPayload, new Date(this.clock.nowMs() + SIGN_WATCH_EVERY_MS));
      } else {
        this.alert("서명 뒤 결제가 체인에서 확인되지 않는다 (심부름 " + errand.id + "): 사람이 본다");
      }
      return;
    }
    await this.applyJudgement(errand, stored, wallet, judged, false);
  }

  /** 접수나 진행 확인 결과로: 진행 카드, 끝, 거절 환불, 다음 확인 시각. */
  private async afterStatus(errand: ErrandRecord, status: PortStatus): Promise<void> {
    if (status.outcome === "rejected") {
      await this.startRefund(errand, "shop_rejected");
      return;
    }
    if (status.outcome === "done") {
      await this.errands.applyEvent(errand.id, { type: "external_done", source: "server" });
      await this.finish(await this.mustGet(errand.id));
      return;
    }
    await this.publish(errand.userId, { type: "live_card", live: this.cards.live(errand, "waiting", errand.substep, await this.liveExtras(errand)) });
    if (status.nextStepAtMs !== undefined) await this.jobs.enqueue(JOB_STATUS_POLL, errand.id + ":" + status.nextStepAtMs, { errandId: errand.id }, new Date(status.nextStepAtMs));
  }

  /** 끝: 끝 진행 카드, 다녀옴 말풍선(영수증 링크), 평가 말풍선. */
  private async finish(errand: ErrandRecord): Promise<void> {
    const detail = await this.errands.getDetail(errand.userId, errand.id);
    await this.publish(errand.userId, { type: "live_card", live: this.cards.live(errand, "done") });
    await this.publish(errand.userId, this.cards.result(errand, detail.receipt !== undefined));
    const rating = this.cards.rating(errand);
    if (rating !== null) await this.publish(errand.userId, rating);
  }

  private async saveReceipt(errand: ErrandRecord, stored: StoredQuote, wallet: Address, judged: Extract<Judgement, { outcome: "confirmed" }>): Promise<void> {
    const receipt = this.payment.toReceipt({
      kind: "pay",
      title: stored.title,
      amountAokrw: BigInt(stored.amountAokrw),
      wallet,
      serviceLabel: stored.serviceName,
      payee: judged.payee,
      txHash: judged.txHash,
      atMs: judged.paidAtMs,
      proofs: this.payment.proofsOf(judged, stored.serviceName),
    });
    await this.errands.saveReceipt(errand.id, "pay", receipt);
  }

  // ---------------------------------------------------------------- 진행 (연결 상태 읽기)

  /** 연결의 진행을 읽어 상태와 진행 카드를 맞춘다 (작업, 목 진행 사건이 부른다). 같은 단계는 두 번 적용하지 않는다. */
  async pollStatus(errandId: string): Promise<void> {
    const errand = await this.errands.find(errandId);
    if (errand === null || errand.status !== "waiting_external" || errand.substep === null || errand.substep === "placing" || errand.substep === "cancel_requested") return;
    const status = await this.connectorCalls().status(errand.userId, errand.serviceId ?? "", errand.id);
    if (status.substep !== undefined && status.substep !== errand.substep) {
      await this.errands.applyEvent(errand.id, { type: "progressed", source: "server", substep: status.substep });
    }
    if (status.outcome === undefined && (status.substep === undefined || status.substep === errand.substep)) {
      // 바뀐 것이 없다: 카드는 다시 보내지 않고 다음 확인 시각만 잡는다
      if (status.nextStepAtMs !== undefined) await this.jobs.enqueue(JOB_STATUS_POLL, errand.id + ":" + status.nextStepAtMs, { errandId: errand.id }, new Date(status.nextStepAtMs));
      return;
    }
    await this.afterStatus(await this.mustGet(errand.id), status);
  }

  @OnEvent("mock.progressed")
  async onMockProgressed(event: { errandId: string }): Promise<void> {
    await this.pollStatus(event.errandId).catch((e: unknown) => this.logger.error("진행 확인 실패 (심부름 " + event.errandId + "): " + String(e)));
  }

  // ---------------------------------------------------------------- 체인 로그 (인덱서가 넣는 작업)

  /**
   * 인덱서가 본 `ErrandPaid`, `ErrandRefunded`를 같은 판정으로 처리한다 (앱이 complete를 못 불렀을 때). 판정 없이 로그만 믿지 않는다:
   * 남이 같은 errandRef로 다른 금액을 냈을 수 있어서 카드 값과 맞는지 payment.judge가 본다. 서명 요청이 있으면 파우치가 승인한 해시와도 맞춰 본다.
   * 심부름이 결제를 받을 수 있는 상태(`running`, `failed`)가 아니어도 버리지 않는다: 체인이 원본이라 기록하고 운영 알림을 남긴다 (이동표 예외).
   */
  async onChainLog(errandId: string, kind: "paid" | "refunded", attempt = 0): Promise<void> {
    const errand = await this.errands.find(errandId);
    if (errand === null) {
      this.logger.warn("체인 로그에 해당하는 심부름이 없다 (" + errandId + ")");
      return;
    }
    if (!PAYMENT_KINDS.includes(errand.kind)) return; // 중고 구매 결제는 market이 맡는다
    if (kind === "refunded") {
      await this.settleRefund(errand, ((await this.errands.lastPayload(errand.id, "cancel_requested"))?.["reason"] as RefundReason | undefined) ?? "user");
      return;
    }
    const stored = this.payableQuote(errand);
    const wallet = await this.users.walletOf(errand.userId);
    const judged = await this.payment.judge(this.judgeInput(errand, stored, wallet));
    if (judged.outcome === "unknown") {
      // 풀리지 않았다 (파우치 응답이 늦거나 영수증이 아직 없음): 이 로그는 인덱서가 다시 주지 않으므로 잠시 뒤 다시 본다 (읽기만)
      if (attempt < CHAIN_LOG_RECHECK_MAX) {
        await this.jobs.enqueue(JOB_CHAIN_LOG, errand.id + ":paid:recheck:" + (attempt + 1), { errandId: errand.id, kind, attempt: attempt + 1 } satisfies ChainLogPayload, new Date(this.clock.nowMs() + CHAIN_LOG_RECHECK_EVERY_MS));
      }
      return;
    }
    if (errand.status === "running" || errand.status === "failed") {
      await this.applyJudgement(errand, stored, wallet, judged, false);
      return;
    }
    if (judged.outcome !== "confirmed") return;
    // 결제를 받을 수 없는 상태의 심부름에 결제가 닿았다: 상태는 두고 기록한다 (errands가 운영 알림을 남긴다)
    const applied = await this.errands.applyEvent(errand.id, {
      type: "paid",
      source: "chain",
      txHash: judged.txHash,
      logIndex: judged.logIndex,
      payload: { paidAtMs: judged.paidAtMs, blockNumber: judged.blockNumber.toString() },
    });
    if (!applied.applied) return;
    if (errand.status === "cancelled") {
      // 그만둔 심부름에 돈이 나갔다 (그만두기 전에 연 서명 창이 뒤늦게 승인됨 등): 환불한다
      this.alert("그만둔 심부름에 결제가 닿았다 (심부름 " + errand.id + "): 환불을 요청한다");
      await this.saveReceipt(errand, stored, wallet, judged);
      const requested = await this.requestRefund(errand);
      await this.jobs.enqueue(JOB_REFUND_WATCH, errand.id + ":orphan:0", { errandId: errand.id, attempt: 0, reason: "orphan", requested } satisfies RefundWatchPayload, new Date(this.clock.nowMs() + REFUND_WATCH_EVERY_MS));
    } else {
      this.alert("결제를 받을 수 없는 상태(" + errand.status + ")의 심부름에 결제가 닿았다 (심부름 " + errand.id + "): 사람이 본다");
    }
  }

  // ---------------------------------------------------------------- 환불

  /**
   * 환불 길 (stop-and-refund.md): 연결에 취소를 알리고(목 연결이 서비스 정산 키로 환불한다, 서버 지갑이 아니다) 환불 확인을 기다린다.
   * 환불 판정은 `ErrandRefunded` 로그다. 환불을 못 요청하면 운영 알림을 남기고 `cancel_requested`에 둔다 (돈이 나갔으니 사람이 본다):
   * 환불 확인 작업이 요청을 다시 한다.
   */
  private async startRefund(errand: ErrandRecord, reason: RefundReason): Promise<void> {
    await this.errands.applyEvent(errand.id, { type: "cancel_requested", source: "server", payload: { refundable: true, reason } });
    if (reason === "shop_rejected" && errand.kind === "reservation") {
      await this.publish(errand.userId, { type: "say", messageId: uuidv7(), text: SHOP_REJECTED_RESERVATION_TEXT, errandId: errand.id });
    }
    const requested = await this.requestRefund(errand);
    await this.jobs.enqueue(JOB_REFUND_WATCH, errand.id + ":0", { errandId: errand.id, attempt: 0, reason, requested } satisfies RefundWatchPayload, new Date(this.clock.nowMs() + REFUND_WATCH_EVERY_MS));
  }

  /**
   * 연결에 환불을 요청한다. 연결에 접수 상태가 없으면(접수가 실패한 결제, 결제 뒤 그만둔 심부름) 연결의 취소는 "없는 주문"이라 하지 못한다:
   * 그때는 접수 없이 환불하는 길(`refundUnplaced`)로 한다. 그래도 못 하면 운영 알림 (환불 확인 작업이 다시 요청한다). 환불이 요청됐으면 true.
   */
  private async requestRefund(errand: ErrandRecord): Promise<boolean> {
    const calls = this.connectorCalls();
    const serviceId = errand.serviceId ?? "";
    try {
      const result = await calls.cancel(errand.userId, serviceId, errand.id);
      if (result.cancelled && result.refundable) return true;
      this.alert("환불해야 하는 결제인데 연결이 환불을 받지 않는다 (심부름 " + errand.id + ")");
      return false;
    } catch (e) {
      if (codeOf(e) === "OFFER_NOT_FOUND") {
        try {
          await calls.refundUnplaced(serviceId, errand.id);
          return true;
        } catch (e2) {
          this.alert("접수 없는 결제의 환불 요청에 실패했다 (심부름 " + errand.id + "): " + codeOf(e2));
          return false;
        }
      }
      this.alert("환불 요청에 실패했다 (심부름 " + errand.id + "): " + codeOf(e));
      return false;
    }
  }

  /** 환불 확인 작업: 영수증 판정이 확정이면 `refunded` 사건과 환불 영수증. 아직이면 같은 일을 잠시 뒤 다시 본다 (읽기와 환불 요청만, 결제는 없다). */
  async watchRefund(errandId: string, attempt: number, reason: RefundReason, requested = true): Promise<void> {
    const errand = await this.errands.find(errandId);
    if (errand === null) return;
    // 그만둔 심부름에 닿은 결제의 환불(orphan)은 cancelled에서, 나머지는 cancel_requested에서 기다린다
    const waiting = reason === "orphan" ? errand.status === "cancelled" : errand.status === "waiting_external" && errand.substep === "cancel_requested";
    if (!waiting) return;
    // 환불을 다시 요청하기 전에 체인을 먼저 본다: 이미 환불됐으면 다시 요청하지 않는다 (이미 환불된 결제를 또 환불하려는 거짓 알림을 막는다)
    const refunded = (await this.payment.paymentStatus(errandRefToBytes32(errand.id))) === "refunded";
    const asked = requested || refunded ? true : await this.requestRefund(errand);
    if (await this.settleRefund(errand, reason)) return;
    if (attempt < REFUND_WATCH_MAX) {
      await this.jobs.enqueue(JOB_REFUND_WATCH, errand.id + (reason === "orphan" ? ":orphan:" : ":") + (attempt + 1), { errandId: errand.id, attempt: attempt + 1, reason, requested: asked } satisfies RefundWatchPayload, new Date(this.clock.nowMs() + REFUND_WATCH_EVERY_MS));
    } else {
      // 환불 영수증이 안 온다: 상태는 cancel_requested에 둔다 (인덱서가 환불 로그를 읽으면 그때 판정한다). 사람이 처리한다
      this.alert("환불 확인이 오래 걸린다 (심부름 " + errand.id + "): 사람이 처리한다");
      if (errand.kind === "reservation") await this.publish(errand.userId, { type: "say", messageId: uuidv7(), text: REFUND_LATE_TEXT, errandId: errand.id });
    }
  }

  /**
   * 환불 판정과 적용 (환불 확인 작업과 인덱서가 같이 쓴다). 판정이 확정이면 `refunded` 사건(같은 로그는 한 번), 환불 영수증, 대화로 알림. 확정이면 true.
   * `cancel_requested`가 아닌 심부름의 환불 로그도 버리지 않는다: 이동표 밖이면 errands가 기록하고 운영 알림을 남긴다 (영수증은 남긴다).
   * 말은 문서에 글이 있는 경우만 한다 (가게가 거절한 주문, order.md). 나머지는 상태 사건(`errand`)만 보내 화면이 다시 읽게 한다.
   */
  private async settleRefund(errand: ErrandRecord, reason: RefundReason): Promise<boolean> {
    const stored = this.payableQuote(errand);
    const wallet = await this.users.walletOf(errand.userId);
    const judged = await this.payment.judgeRefund(errandRefToBytes32(errand.id), wallet);
    if (judged.outcome !== "confirmed") return false;
    const applied = await this.errands.applyEvent(errand.id, { type: "refunded", source: "chain", txHash: judged.txHash, logIndex: judged.logIndex, payload: { atMs: judged.atMs } });
    if (!applied.applied) return true;
    // 환불 영수증의 "보낸 곳"은 체인의 결제 기록에서 읽는다 (결제 영수증에는 짧은 글만 남아 있다)
    const payee = await this.payment.payeeOf(errandRefToBytes32(errand.id));
    await this.errands.saveReceipt(
      errand.id,
      "refund",
      this.payment.toReceipt({
        kind: "refund",
        title: stored.title,
        amountAokrw: judged.amountAokrw,
        wallet,
        serviceLabel: stored.serviceName,
        payee,
        txHash: judged.txHash,
        atMs: judged.atMs,
        proofs: this.payment.refundProofsOf(judged, stored.serviceName),
      }),
    );
    if (applied.errand.status !== "cancelled" || errand.status !== "waiting_external") return true;
    if (reason === "shop_rejected" && errand.kind === "order") {
      await this.publish(errand.userId, { type: "result", errandId: errand.id, text: SHOP_REJECTED_TEXT, receipt: true });
    } else {
      await this.publish(errand.userId, { type: "errand", errand: this.cards.view(await this.mustGet(errand.id)) });
    }
    return true;
  }

  // ---------------------------------------------------------------- 그만두기, 취소

  /**
   * `POST /errands/:id/decline`: 돈이 나가기 전 심부름을 그만둔다. 서명 창이 열려 있을 수 있는 심부름은 그만둘 수 없다:
   * 그만뒀는데 사용자가 승인하면 돈이 나가기 때문이다 (파우치에는 요청을 거두는 호출이 없다). 체인에 결제가 이미 있어도 그만둘 수 없다 (판정이 먼저).
   */
  async decline(userId: string, errandId: string): Promise<{ errand: ErrandView }> {
    const errand = await this.errands.get(userId, errandId);
    if (!(DECLINABLE as readonly string[]).includes(errand.status)) throw new AppError("VALIDATION", "지금은 그만둘 수 없다 (" + errand.status + ")");
    await this.assertNothingInFlight(errand);
    await this.errands.applyEvent(errandId, { type: "declined", source: "user" });
    return { errand: this.cards.view(await this.mustGet(errandId)) };
  }

  private async assertNothingInFlight(errand: ErrandRecord): Promise<void> {
    if (!PAYMENT_KINDS.includes(errand.kind)) return;
    if (errand.signRequestId != null) {
      let status;
      try {
        // 승인됐어도 지갑의 호출이 되돌려졌으면 죽은 요청이다 (돈은 안 나갔다): 그만둘 수 있다
        status = await this.payment.signingOutcome(errand.signRequestId, await this.users.walletOf(errand.userId));
      } catch {
        throw new AppError("POUCHI_BUSY", "서명 요청의 상태를 확인하지 못해 지금은 그만둘 수 없다");
      }
      if (status === "pending" || status === "approved") throw new AppError("POUCHI_BUSY", "서명 창이 아직 열려 있어 지금은 그만둘 수 없다");
    }
    if ((await this.payment.paymentStatus(errandRefToBytes32(errand.id))) !== "none") throw new AppError("VALIDATION", "결제가 이미 나가서 그만둘 수 없다. 확인하는 중이다");
  }

  /** `POST /errands/:id/cancel/prepare`: 취소 시트의 확인 카드와 취소용 토큰. 결제된 뒤 환불을 기다리기 전에만 (접수 중에는 안 된다). */
  async cancelPrepare(userId: string, errandId: string): Promise<{ card: ConfirmCard }> {
    const detail = await this.errands.getDetail(userId, errandId);
    if (!detail.cancellable) throw new AppError("VALIDATION", "지금은 취소할 수 없다");
    return { card: await this.cards.confirm(detail.errand, "cancel", { noRefund: await this.pastRefundDeadline(detail.errand) }) };
  }

  /**
   * 환불 기한이 지났나 (예약, 견적의 기한). 가게가 거절한 예약은 기한과 상관없이 환불이라 아니다. 기한을 모르면 아니다 (연결이 취소 결과로 정한다).
   * 지났으면 취소 시트가 "못 돌려받아용"을 먼저 알린다 (연결도 같은 기준으로 환불 없이 취소한다).
   */
  private async pastRefundDeadline(errand: ErrandRecord): Promise<boolean> {
    if (errand.kind !== "reservation") return false;
    const stored = StoredQuoteSchema.safeParse(errand.quote);
    if (!stored.success || stored.data.refundDeadlineMs === undefined || this.clock.nowMs() <= stored.data.refundDeadlineMs) return false;
    const status = await this.connectorCalls().status(errand.userId, errand.serviceId ?? "", errand.id).catch(() => undefined);
    return status?.outcome !== "rejected";
  }

  /** `POST /errands/:id/cancel`: 취소 토큰 검사 -> 연결에 취소 -> 환불을 기다린다 (환불할 것이 없으면 바로 취소됨). */
  async cancel(userId: string, errandId: string, body: { consentToken: string }): Promise<{ errand: ErrandView }> {
    const detail = await this.errands.getDetail(userId, errandId);
    if (!detail.cancellable) throw new AppError("VALIDATION", "지금은 취소할 수 없다");
    const errand = detail.errand;
    await this.consent.consume(body.consentToken, { userId, errandId, payloadHash: this.cards.payloadHash(errand, "cancel"), action: "cancel" });
    const result = await this.connectorCalls().cancel(userId, errand.serviceId ?? "", errand.id);
    if (!result.cancelled) throw new AppError("VALIDATION", result.reason === "too_late" ? "취소할 수 있는 시간이 지났다" : "이미 끝난 심부름이라 취소할 수 없다");
    await this.errands.applyEvent(errandId, { type: "cancel_requested", source: "user", payload: { refundable: result.refundable, reason: "user" } });
    if (result.refundable) {
      await this.jobs.enqueue(JOB_REFUND_WATCH, errandId + ":0", { errandId, attempt: 0, reason: "user", requested: true } satisfies RefundWatchPayload, new Date(this.clock.nowMs() + REFUND_WATCH_EVERY_MS));
    }
    return { errand: this.cards.view(await this.mustGet(errandId)) };
  }

  /** `POST /errands/:id/resume`: 막힌 심부름의 새 확인 카드 (한도를 고치거나 지갑을 채우고 돌아왔을 때). 서버 멈춤이면 카드를 만들지 않는다. */
  async resume(userId: string, errandId: string): Promise<{ next: "new_card"; card: ConfirmCard }> {
    const errand = await this.errands.get(userId, errandId);
    // 실패한 카드도 새 카드를 받을 수 있다 (옛 확인 토큰이 보관 기한이 지나 지워졌으면 같은 카드를 다시 누를 수 없다)
    if (errand.status !== "blocked" && errand.status !== "failed") throw new AppError("VALIDATION", "막히거나 실패한 심부름이 아니다");
    if (await this.users.isServerPaused(userId)) throw new AppError("SERVICE_UNAVAILABLE", "서버 멈춤이라 카드를 만들지 않는다");
    return { next: "new_card", card: await this.issueCard(errandId) };
  }

  // ---------------------------------------------------------------- 받는 사건

  /**
   * 한도를 올리거나 서비스를 켠 뒤(체인에서 바뀐 것이 확인됐을 때): 그 서비스에서 기다리던 심부름마다 새 확인 카드를 보낸다.
   * 막힌 심부름은 늘, 확인 기다림은 카드의 토큰이 쓰였거나 지났을 때만 (한도 정하기 응답을 받은 카드). 같은 일로 사건이 두 번 와도 카드는 한 번이다.
   * 체인 멈춤이 풀렸으면(`paused: false`) 멈춤으로 막힌 심부름에 새 카드.
   */
  @OnEvent(EVENTS.permsChanged)
  async onPermsChanged(event: PermsChangedEvent): Promise<void> {
    if (event.serviceId !== undefined) {
      for (const errand of await this.errands.listWaitingOnService(event.userId, event.serviceId)) {
        if (!PAYMENT_KINDS.includes(errand.kind)) continue;
        if (errand.status === "awaiting_confirm" && (await this.consent.hasLive(errand.id, "pay"))) continue;
        await this.reissue(errand.id);
      }
    }
    if (event.paused === false) {
      for (const errand of await this.errands.listBlocked(event.userId, "CHAIN_PAUSED")) await this.reissue(errand.id);
    }
  }

  /**
   * 지갑을 채운 뒤: 잔액 부족으로 막힌 심부름 중 이제 낼 수 있는 것에 새 확인 카드 (한 번만: 이미 카드가 있으면 상태가 달라 건너뛴다).
   * 낼 수 있는지는 막힌 금액을 합쳐서 본다 (오래된 것부터 잔액에서 빼 간다): 둘 다 한 번씩은 낼 수 있어도 합이 잔액보다 크면 하나만 새 카드를 받는다.
   */
  @OnEvent(EVENTS.walletFunded)
  async onWalletFunded(event: WalletFundedEvent): Promise<void> {
    let remaining = event.balance;
    for (const errand of [...(await this.errands.listBlocked(event.userId, "CHAIN_INSUFFICIENT_FUNDS"))].reverse()) {
      if (errand.amountAokrw === null || errand.amountAokrw > remaining) continue;
      if (!(await this.reissue(errand.id, "채웠어용! 이어서 다녀올까용?"))) continue;
      remaining -= errand.amountAokrw;
    }
  }

  // ---------------------------------------------------------------- 도우미

  /** 운영 알림 (지금은 로그, 키와 값은 찍지 않는다). */
  private alert(message: string): void {
    this.logger.error("운영 알림: " + message);
  }

  /**
   * 막힘: `blocked` 사건, 막힘 카드. 카드는 응답으로 주고 대화 기록에도 싣는다 (앱이 다시 열려도 지금 카드가 보이게).
   * 서명을 취소한 뒤 다시 누른 `failed` 심부름은 이동표대로 먼저 `running`을 거친다.
   */
  private async blocked(errand: ErrandRecord, code: AppErrorCode, context: Parameters<CardsService["blocked"]>[2] = {}): Promise<ConfirmResponse & { next: "blocked" }> {
    await this.toRunning(errand);
    await this.errands.applyEvent(errand.id, { type: "blocked", source: "server", code });
    const card = await this.cards.blocked(await this.mustGet(errand.id), code, context);
    const serviceId = errand.serviceId === null ? {} : { serviceId: errand.serviceId };
    await this.publish(errand.userId, { type: "blocked", errandId: errand.id, ...serviceId, code, card });
    return { next: "blocked", code, ...serviceId, card };
  }

  /**
   * 새 확인 카드 (만료, 가격 바뀜). 새 견적이 있으면 심부름의 견적을 먼저 바꾼다. 카드는 응답으로 주고 대화 기록에도 싣는다.
   * 가격이 바뀐 것은 "가격이 바뀌었어용"을 먼저 말한다 (errors.md QUOTE_CHANGED).
   */
  private async freshCard(errand: ErrandRecord, stored: StoredQuote, fresh: PortQuote | null, why: "price" | "expired"): Promise<ConfirmResponse> {
    if (fresh !== null) {
      const next: StoredQuote = {
        ...stored,
        amountAokrw: fresh.amountAokrw.toString(),
        // 견적이 묶은 offerRef가 새로 정해진다 (접수와 해시는 이것). 다시 견적할 때 쓰는 검색의 ref는 그대로 둔다
        offerRef: fresh.offerRef,
        searchOfferRef: stored.searchOfferRef ?? stored.offerRef,
        quoteHash: fresh.quoteHash,
        expiresAtMs: fresh.expiresAtMs,
        lines: fresh.lines.map((l) => ({ label: l.label, qty: l.qty, unitAokrw: l.unitAokrw.toString(), amountAokrw: l.amountAokrw.toString() })),
      };
      await this.errands.replaceQuote(errand.id, next, fresh.amountAokrw);
    }
    if (errand.kind === "reservation") {
      // 새 카드에는 새 보류가 따른다 (옛 보류는 놓였거나 가격이 달라졌다). 자리가 없으면 카드 대신 막힘
      try {
        await this.holdSeat(errand, fresh === null ? stored : { ...stored, amountAokrw: fresh.amountAokrw.toString(), offerRef: fresh.offerRef, quoteHash: fresh.quoteHash, expiresAtMs: fresh.expiresAtMs, lines: fresh.lines.map((l) => ({ label: l.label, qty: l.qty, unitAokrw: l.unitAokrw.toString(), amountAokrw: l.amountAokrw.toString() })) });
      } catch (e) {
        return this.quoteFailed(errand, stored, e);
      }
    }
    const card = await this.issueCard(errand.id);
    if (why === "price") await this.publish(errand.userId, { type: "say", messageId: uuidv7(), text: PRICE_CHANGED_TEXT, errandId: errand.id });
    else if (errand.kind === "reservation") await this.publish(errand.userId, { type: "say", messageId: uuidv7(), text: RESERVATION_RECHECK_TEXT, errandId: errand.id });
    await this.publish(errand.userId, { type: "confirm_card", card });
    return { next: "new_card", card };
  }

  /** 카드를 새로 내고 상태를 awaiting_confirm으로 (이전 카드의 토큰은 새 토큰이 대신한다). */
  private async issueCard(errandId: string): Promise<ConfirmCard> {
    await this.errands.applyEvent(errandId, { type: "card_issued", source: "server" });
    const card = await this.cards.confirm(await this.mustGet(errandId), "pay");
    await this.errands.setLastCard(errandId, card);
    return card;
  }

  /** 새 카드를 만들어 대화로 보낸다 (사용자 요청 없이 생긴 새 카드: 한도 올린 뒤, 지갑 채운 뒤). 서버 멈춤이면 카드를 만들지 않는다. 낸 카드가 있으면 true. */
  private async reissue(errandId: string, say?: string): Promise<boolean> {
    const errand = await this.mustGet(errandId);
    if (await this.users.isServerPaused(errand.userId)) return false;
    const card = await this.issueCard(errandId);
    if (say !== undefined) await this.publish(errand.userId, { type: "say", messageId: uuidv7(), text: say, errandId });
    await this.publish(errand.userId, { type: "confirm_card", card });
    return true;
  }

  private async publish(userId: string, event: ChatEvent): Promise<void> {
    await this.events.emitAsync(EVENTS.chatPublish, { userId, event } satisfies ChatPublishEvent);
  }

  private payInput(errand: ErrandRecord, stored: StoredQuote, wallet: Address): PayInput {
    return { wallet, errandRef: errandRefToBytes32(errand.id), serviceId: errand.serviceId ?? "", amountAokrw: BigInt(stored.amountAokrw), quoteHash: stored.quoteHash as Hex };
  }

  /** 판정에 넘기는 값: 카드 값, 현재 서명 요청, 이 심부름에 만든 모든 서명 요청 (앞선 요청의 뒤늦은 승인도 알아보게). */
  private judgeInput(errand: ErrandRecord, stored: StoredQuote, wallet: Address): JudgeInput {
    return {
      ...this.payInput(errand, stored, wallet),
      ...(errand.signRequestId == null ? {} : { requestId: errand.signRequestId }),
      ...(errand.signRequestIds === undefined || errand.signRequestIds.length === 0 ? {} : { requestIds: errand.signRequestIds }),
    };
  }

  private portQuote(stored: StoredQuote): PortQuote {
    return {
      offerRef: stored.offerRef ?? "",
      amountAokrw: BigInt(stored.amountAokrw),
      lines: stored.lines.map((l) => ({ label: l.label, qty: l.qty, unitAokrw: BigInt(l.unitAokrw), amountAokrw: BigInt(l.amountAokrw) })),
      expiresAtMs: stored.expiresAtMs ?? 0,
      quoteHash: stored.quoteHash as Hex,
    };
  }

  /** 결제할 수 있는 심부름인지와 견적을 확인한다 (견적에 연결의 offerRef가 없으면 다시 확인할 수 없어 거절한다). */
  private payableQuote(errand: ErrandRecord): StoredQuote {
    if (!PAYMENT_KINDS.includes(errand.kind)) throw new AppError("SERVICE_UNAVAILABLE", "이 종류의 확인은 이 길로 처리하지 않는다: " + errand.kind);
    const parsed = StoredQuoteSchema.safeParse(errand.quote);
    if (!parsed.success || errand.serviceId === null) throw new AppError("INTERNAL", "심부름에 견적이나 서비스가 없다");
    if (parsed.data.offerRef === undefined) throw new AppError("INTERNAL", "견적에 offerRef가 없다: 연결의 견적 값을 그대로 옮겨 적어야 견적을 다시 확인할 수 있다");
    return parsed.data;
  }

  /** 연결 모듈의 호출. 연결 레인이 구현하기 전에는 있는 척하지 않고 거절한다. */
  private connectorCalls(): ConnectorCalls {
    const c = this.connectors as unknown as Partial<ConnectorCalls>;
    if (c.quote === undefined || c.place === undefined || c.status === undefined || c.cancel === undefined) {
      throw new AppError("SERVICE_UNAVAILABLE", "연결 모듈에 quote, place, status, cancel 호출이 아직 없다");
    }
    const refundUnplaced = c.refundUnplaced?.bind(c) ?? ((): Promise<void> => Promise.reject(new AppError("SERVICE_UNAVAILABLE", "접수 없는 결제를 환불하는 호출이 없다")));
    const hold = c.hold?.bind(c) ?? ((): Promise<never> => Promise.reject(new AppError("SERVICE_UNAVAILABLE", "자리 보류 호출이 없다")));
    return { quote: c.quote.bind(c), place: c.place.bind(c), status: c.status.bind(c), cancel: c.cancel.bind(c), refundUnplaced, hold };
  }

  private async mustGet(errandId: string): Promise<ErrandRecord> {
    const errand = await this.errands.find(errandId);
    if (errand === null) throw new AppError("NOT_FOUND", "심부름이 없다");
    return errand;
  }
}

/** 견적 다시 확인: 금액과 줄이 같으면 같은 견적이다 (해시는 만료 시각이 들어 있어 견주지 않는다). */
function sameOffer(fresh: PortQuote, stored: StoredQuote): boolean {
  if (fresh.amountAokrw !== BigInt(stored.amountAokrw)) return false;
  if (fresh.lines.length !== stored.lines.length) return false;
  return fresh.lines.every((l, i) => {
    const s = stored.lines[i];
    return s !== undefined && l.label === s.label && l.qty === s.qty && l.unitAokrw === BigInt(s.unitAokrw) && l.amountAokrw === BigInt(s.amountAokrw);
  });
}

function codeOf(e: unknown): AppErrorCode {
  return e instanceof AppError ? e.code : "INTERNAL";
}
