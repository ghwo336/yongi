import type { OnModuleInit } from "@nestjs/common";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { EventEmitter2, OnEvent } from "@nestjs/event-emitter";
import type { Address, AppErrorCode, ChatEvent, ConfirmCard, ConfirmResponse, ErrandKind, ErrandView, OptionDetail, SignStep } from "@yongi/shared";
import type { z } from "zod";
import { AppError, ConfirmCardSchema, errandRefToBytes32, formatKstDate, formatWon } from "@yongi/shared";
import { keccak256, toBytes } from "viem";
import type { Hex } from "viem";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { EVENTS } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { JOB_CHAIN_LOG } from "../../common/job-names";
import type { ChatPublishEvent, ChatReplaceCardEvent, ErrandAnsweredEvent, ErrandConfirmedEvent, PermsChangedEvent, WalletFundedEvent } from "../../common/events";
import { CallsService } from "../calls/calls.service";
import { ASK_ANSWER_WINDOW_MS, RefundCallService } from "../calls/refund-call.service";
import { AgentsService } from "../agents/agents.service";
import { CardsService } from "../cards/cards.service";
import { orderDetail, reserveDetail, trainDetail } from "../cards/option-detail";
import { ReservePickContextSchema, StoredQuoteSchema, TrainPickContextSchema, SubscriptionPlanSchema } from "../cards/errand-record";
import type { ErrandRecord, StoredQuote, SubscriptionPlan } from "../cards/errand-record";
import { WEEK_SEC, planLastRoundMs } from "../cards/subscription-cards";
import { REFUND_LATE_TEXT, SHOP_REJECTED_RESERVATION_TEXT, SHOP_REJECTED_TEXT, shopNameOf, storeConfirmedText } from "../cards/live-card";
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
/** 결제를 확인하고 판정하는 길을 타는 종류: 중고 구매(buy, serviceId market)가 더해진다. 중고는 연결(connector)이 없어 견적 다시 확인, 접수, 진행 읽기를 하지 않는다. */
const PAY_CONFIRM_KINDS: readonly ErrandKind[] = [...PAYMENT_KINDS, "buy"];
/** 중고 거래의 서비스 id (연결 없음, 에스크로 서비스). 구매 심부름은 이 id로 만든다. */
const MARKET_SERVICE_ID = "market";
/** 사용자가 카드에서 그만둘 수 있는 상태 (이동표 `declined`). */
const DECLINABLE = ["draft", "needs_info", "planning", "awaiting_confirm", "blocked", "failed"] as const;

/** 서비스 이름 글 (agent의 service-names와 같은 값: agent를 import할 수 없어 사본). */
const SERVICE_LABELS: Readonly<Record<string, string>> = { "order-mock": "주문 서비스", "reservation-mock": "예약 서비스" };

export const JOB_STATUS_POLL = "errand.status_poll";
export const JOB_REFUND_WATCH = "errand.refund_watch";
/** 서명 요청 기한이 지난 뒤(또는 승인 뒤 체인에 안 보일 때) 판정을 한 번 더 한다: 서명 중으로 영원히 남지 않게. */
export const JOB_SIGN_WATCH = "errand.sign_watch";
/** 접수 중(placing)에서 멈춘 심부름을 이어서 접수한다 (접수는 같은 errandRef로 다시 불러도 연결이 첫 결과를 준다). */
export const JOB_PLACE_RECOVER = "errand.place_recover";
/** 예약 보류 시각(10분)이 지난 뒤 결제 전이면 보류를 놓는다. */
export const JOB_HOLD_EXPIRE = "errand.hold_expire";
/** 전화 확인을 기다리는 예약(planning)을 접는 작업 (전화 확인 카드를 안 눌렀을 때). */
export const JOB_CALL_PARENT_EXPIRE = "errand.call_parent_expire";
/** 전화 확인 카드를 기다리는 시간 (위키에 없는 값, 고른 값: 30분). */
const CALL_PARENT_WAIT_MS = 30 * 60_000;
/** 통화에서 받아 적은 자리 답이 "없다"는 뜻인 글 (자리 없음, 안 돼요, 마감, 꽉 참). 글로 받은 답이라 이 말들만 거른다. */
const NO_SEAT_ANSWER = /없|안\s*돼|안돼|불가|마감|꽉|만석|full/i;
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
type CallParentExpirePayload = { errandId: string };
type HoldExpirePayload = { errandId: string; expiresAtMs: number };

/** 구독 회차 가격이 올랐을 때 말 (subscription.md 예외 표). */
const PRICE_UP_TEXT = "올랐어용";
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
    @Inject(RefundCallService) protected readonly refundCallsPort?: RefundCallService,
    @Inject(AgentsService) protected readonly agents?: AgentsService,
  ) {}

  private get refundCalls(): RefundCallService {
    if (this.refundCallsPort === undefined) throw new AppError("SERVICE_UNAVAILABLE", "환불 전화 서비스가 없다");
    return this.refundCallsPort;
  }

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
    this.jobs.register<CallParentExpirePayload>(JOB_CALL_PARENT_EXPIRE, once(JOB_CALL_PARENT_EXPIRE, async (p) => void (await this.expireCallParent(p.errandId))), opts);
    this.jobs.register<HoldExpirePayload>(JOB_HOLD_EXPIRE, once(JOB_HOLD_EXPIRE, (p) => this.expireHold(p.errandId, p.expiresAtMs)), opts);
  }

  // ---------------------------------------------------------------- 초안

  /**
   * 심부름 만들기 + 확인 카드 (agent, 구독, 제안이 부른다). 카드는 호출한 쪽이 대화에 싣는다.
   * 예약은 `draftReservation`이 결과 종류(카드, 전화로 확인, 자리 없음)를 나눠 준다: 이 함수는 카드가 나오지 않으면 던진다 (옛 호출 모양).
   */
  async draft(input: DraftInput): Promise<{ errand: ErrandRecord; card: ConfirmCard }> {
    if (input.kind === "reservation") {
      const r = await this.draftReservation(input);
      if (r.kind === "card") return { errand: r.errand, card: r.card };
      throw new AppError(r.kind === "call_required" ? "SERVICE_UNAVAILABLE" : "OFFER_SOLD_OUT", r.kind === "call_required" ? "전화로 확인해야 하는 곳이라 결제 카드를 만들 수 없다" : "원하는 시간에 자리가 없다");
    }
    const created = await this.createDraftErrand(input, input.quote);
    const card = await this.issueCard(created.id);
    return { errand: await this.mustGet(created.id), card };
  }

  /**
   * 예약 초안 (reservation.md 흐름 3, 예외 표). 결과는 셋 중 하나다:
   * - `card`: 카드 전에 자리를 잡고(10분 보류) 보증금 확인 카드를 냈다.
   * - `call_required`: 전화로 확인하는 가게다. 보류도 카드도 만들지 않고 심부름은 `planning`에 둔다: 호출한 쪽이 전화 심부름(`call-shop`)을 만들어 그 확인 카드를 먼저 띄우고, 이 심부름은 그 뒤에 이어간다.
   * - `no_seat`: 원한 시간에 자리가 없다. 심부름은 `planning`에 둔다: 호출한 쪽이 되는 시간을 찾아 대안 심부름(`noSeat` 글이 붙은 견적)으로 다시 부른다 (ReserveNoSeat 카드).
   * 환불 기한을 모르는 견적은 카드를 만들지 않는다 (취소 시트가 환불을 약속하거나 부정할 수 없다). 환불 기한이 이미 지난 시간은 거절한다 (처음부터 환불이 없는 예약은 시안이 정해질 때까지, DR-41).
   */
  async draftReservation(input: DraftInput): Promise<{ kind: "card"; errand: ErrandRecord; card: ConfirmCard } | { kind: "call_required" | "no_seat"; errand: ErrandRecord }> {
    if (input.kind !== "reservation") throw new AppError("VALIDATION", "예약이 아니다");
    const quote = await this.withRefundDeadline(input.userId, input.serviceId, input.quote);
    if (quote.refundDeadlineMs !== undefined && quote.refundDeadlineMs <= this.clock.nowMs()) {
      throw new AppError("VALIDATION", "환불 기한이 이미 지난 시간이라 보증금을 돌려받을 수 없다. 이 예약은 아직 만들 수 없다", { field: "startAtMs" });
    }
    const created = await this.createDraftErrand(input, quote);
    if (await this.needsCall(input.userId, input.serviceId, quote)) {
      // 전화 확인 카드를 안 누르면 이 예약이 planning에 남지 않게 기다림 시간 뒤에 접는다
      await this.jobs.enqueue(JOB_CALL_PARENT_EXPIRE, created.id, { errandId: created.id } satisfies CallParentExpirePayload, new Date(this.clock.nowMs() + CALL_PARENT_WAIT_MS));
      return { kind: "call_required", errand: await this.mustGet(created.id) };
    }
    try {
      await this.holdSeat(await this.mustGet(created.id), quote);
    } catch (e) {
      if (codeOf(e) === "OFFER_SOLD_OUT") return { kind: "no_seat", errand: await this.mustGet(created.id) };
      await this.errands.applyEvent(created.id, { type: "failed", source: "server", code: codeOf(e) });
      throw e;
    }
    const card = await this.issueCard(created.id);
    return { kind: "card", errand: await this.mustGet(created.id), card };
  }

  /**
   * 전화로 자리를 확인한 가게의 예약을 잇는다 (확인하는 전화가 `completed`로 끝난 뒤, agent의 follow-ups가 부른다): 예약 심부름(`planning`)에 자리 보류와 보증금 확인 카드를 낸다.
   * 가게는 전화로 확인됐으므로 `call_required`로 다시 보내지 않는다. 통화가 끝났다는 것만으로는 자리가 있다는 뜻이 아니다:
   * 1. 확인 전화(이 심부름의 `call_shop` 자식)가 받아 적은 자리 답을 본다. 답이 없거나 없다는 답이면 이 예약은 접는다 (자리가 확인되지 않았다).
   *    답 읽기는 calls의 `answersOf(errandId)`가 한다 (아직 없으면 이 확인은 건너뛰고 아래 견적과 보류가 자리를 가른다: 위키 확인 필요).
   * 2. 연결에서 견적을 다시 받는다 (값이 달라졌으면 새 값으로), 3. 자리를 잡는다 (보류). 안 되면 접는다.
   * 카드는 호출한 쪽이 대화에 싣는다. 이미 카드가 나갔으면(`awaiting_confirm`) 같은 카드를 다시 준다. 접으면 undefined.
   */
  async draftReservationAfterCall(userId: string, errandId: string): Promise<{ card: ConfirmCard } | undefined> {
    const errand = await this.errands.get(userId, errandId);
    if (errand.kind !== "reservation") throw new AppError("VALIDATION", "예약이 아니다");
    if (errand.status === "awaiting_confirm") {
      const last = ConfirmCardSchema.safeParse(errand.lastCard);
      return last.success ? { card: last.data } : undefined;
    }
    if (errand.status !== "planning") throw new AppError("VALIDATION", "지금은 이어갈 수 없다 (" + errand.status + ")");
    if (await this.users.isServerPaused(userId)) throw new AppError("SERVICE_UNAVAILABLE", "서버 멈춤이라 카드를 만들지 않는다");
    const fold = async (code?: AppErrorCode): Promise<undefined> => {
      await this.errands.applyEvent(errand.id, code === undefined ? { type: "declined", source: "server" } : { type: "failed", source: "server", code });
      return undefined;
    };
    if (!(await this.seatConfirmedByCall(errand))) return fold();
    let stored = this.payableQuote(errand);
    const serviceId = errand.serviceId ?? "";
    try {
      const fresh = await this.connectorCalls().quote(userId, serviceId, stored.searchOfferRef ?? stored.offerRef ?? "", stored.quoteParams ?? {});
      if (!sameOffer(fresh, stored)) {
        stored = {
          ...stored,
          amountAokrw: fresh.amountAokrw.toString(),
          offerRef: fresh.offerRef,
          searchOfferRef: stored.searchOfferRef ?? stored.offerRef,
          quoteHash: fresh.quoteHash,
          expiresAtMs: fresh.expiresAtMs,
          lines: fresh.lines.map((l) => ({ label: l.label, qty: l.qty, unitAokrw: l.unitAokrw.toString(), amountAokrw: l.amountAokrw.toString() })),
        };
        await this.errands.replaceQuote(errand.id, stored, fresh.amountAokrw);
      }
      await this.holdSeat(await this.mustGet(errand.id), stored);
    } catch (e) {
      const code = codeOf(e);
      return code === "OFFER_SOLD_OUT" || code === "OFFER_NOT_FOUND" ? fold() : fold(code);
    }
    return { card: await this.issueCard(errand.id) };
  }

  /** 확인 전화가 받아 적은 자리 답이 "있다"인가. 답이 없거나 없다는 글이면 아니다. 답을 읽는 길(calls.answersOf)이 아직 없으면 이 확인은 건너뛴다. */
  private async seatConfirmedByCall(parent: ErrandRecord): Promise<boolean> {
    const answersOf = (this.calls as unknown as Partial<{ answersOf: (errandId: string) => Promise<Record<string, string>> }>).answersOf;
    if (answersOf === undefined) {
      this.logger.warn("통화의 자리 답을 읽는 길(calls.answersOf)이 없어 이 확인은 건너뛴다 errand=" + parent.id);
      return true;
    }
    const call = (await this.errands.childrenOf(parent.id)).filter((c) => c.kind === "call_shop").at(-1);
    if (call === undefined) return false;
    const answers = Object.values(await answersOf.call(this.calls, call.id)).join(" ").trim();
    return answers !== "" && !NO_SEAT_ANSWER.test(answers);
  }

  /**
   * 전화 확인을 기다리는 예약(`planning`)이 영원히 남지 않게 한다: 확인 카드를 안 눌렀거나(기다림 시간이 지남) 전화 심부름을 그만뒀거나 실패했으면 예약과 안 눌린 전화 카드를 접는다.
   * 전화가 걸리는 중이거나 미뤄 건 전화가 있으면 건드리지 않는다 (끝나면 follow-ups가 이어 간다).
   */
  async expireCallParent(parentId: string): Promise<boolean> {
    const parent = await this.errands.find(parentId);
    if (parent === null || parent.kind !== "reservation" || parent.status !== "planning") return false;
    const calls = (await this.errands.childrenOf(parentId)).filter((c) => c.kind === "call_shop");
    if (calls.some((c) => c.status === "running" || c.status === "waiting_external" || c.status === "done")) return false;
    for (const c of calls) if ((DECLINABLE as readonly string[]).includes(c.status)) await this.errands.applyEvent(c.id, { type: "declined", source: "server" }).catch(() => undefined);
    // 전화 심부름을 접으면서 사건(onCallErrandChanged)이 이미 예약을 접었을 수 있다
    if ((await this.errands.find(parentId))?.status !== "planning") return true;
    await this.errands.applyEvent(parentId, { type: "declined", source: "server" });
    return true;
  }

  /** 전화 심부름이 그만둬지거나 실패하면(카드에서 그만둘래, 끝내 못 검) 그 전화를 기다리던 예약도 접는다. */
  @OnEvent(EVENTS.errandChanged)
  async onCallErrandChanged(event: { errandId: string; to: string }): Promise<void> {
    if (event.to !== "cancelled" && event.to !== "failed") return;
    const errand = await this.errands.find(event.errandId);
    if (errand === null || errand.kind !== "call_shop" || errand.parentId == null) return;
    await this.expireCallParent(errand.parentId).catch((e: unknown) => this.logger.warn("전화를 기다리던 예약을 접지 못했다 " + (e instanceof Error ? e.name : "unknown")));
  }

  /** 대안 시간의 예약 심부름 (원한 시간에 자리가 없을 때): 같은 초안 길(보류, 카드)로 ReserveNoSeat 모양의 확인 카드를 낸다. 시간 글("7시", "7시 반")은 호출한 쪽이 검색 결과에서 만든다. */
  async draftReservationAlternative(input: DraftInput & { noSeat: { wantedHourText: string; altHourText: string } }): Promise<{ kind: "card"; errand: ErrandRecord; card: ConfirmCard } | { kind: "call_required" | "no_seat"; errand: ErrandRecord }> {
    return this.draftReservation({ ...input, quote: { ...input.quote, noSeat: input.noSeat } });
  }

  private async createDraftErrand(input: DraftInput, quote: StoredQuote): Promise<ErrandRecord> {
    if (!PAYMENT_KINDS.includes(input.kind)) throw new AppError("VALIDATION", "이 종류의 초안은 아직 이 길이 없다: " + input.kind);
    if (await this.users.isServerPaused(input.userId)) throw new AppError("SERVICE_UNAVAILABLE", "서버 멈춤이라 카드를 만들지 않는다");
    // 0원은 결제하지 않는다: ErrandRouter가 0원 pay를 되돌린다 (BadAmount). 보증금 0원 예약은 호재 님 결정(Q-69) 전까지 거절한다
    if (BigInt(quote.amountAokrw) <= 0n) throw new AppError("VALIDATION", "0원은 결제할 수 없다 (보증금 0원 예약은 아직 열리지 않았다, Q-69)", { field: "amountAokrw" });
    const created = await this.errands.create({
      userId: input.userId,
      kind: input.kind,
      serviceId: input.serviceId,
      amountAokrw: BigInt(quote.amountAokrw),
      quote,
      ...(input.parentId === undefined ? {} : { parentId: input.parentId }),
    });
    await this.errands.applyEvent(created.id, { type: "planning_started", source: "server" });
    return created;
  }

  /** 전화로 확인해야 하는 가게인가 (연결의 후보 정보 `confirmBy`). 연결에 그 호출이 없으면 아니다. */
  private async needsCall(userId: string, serviceId: string, stored: StoredQuote): Promise<boolean> {
    const getOffer = (this.connectors as Partial<Pick<ConnectorsService, "getOffer">>).getOffer;
    if (getOffer === undefined) return false;
    try {
      const offer = await getOffer.call(this.connectors, userId, serviceId as never, stored.searchOfferRef ?? stored.offerRef ?? "");
      return offer.confirmBy === "call";
    } catch {
      return false;
    }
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
  async confirm(userId: string, errandId: string, body: { consentToken: string; photoIds?: string[] }): Promise<ConfirmResponse> {
    const errand = await this.errands.get(userId, errandId);
    // 전화는 calls가 확인 토큰 검사, 상태 사건, 막힘 카드, 미뤄 걸기까지 맡는다: 결과를 그대로 돌려준다 (여기서 consent_used를 적용하지 않는다)
    if (errand.kind === "call_shop" || errand.kind === "call_refund") return this.calls.confirmAndStart(userId, errandId, body);
    const startPlan = this.startPlanOf(errand);
    if (startPlan !== undefined) return this.confirmSubscriptionStart(errand, startPlan, body);
    // 돈 없는 확인(action peer): 판매 심부름, 아직 성사 전인 구매 심부름(구하기 초안). 성사 뒤 구매자 결제 카드(견적이 있다)는 아래 결제 길
    if (errand.kind === "sell" || (errand.kind === "buy" && !this.isMarketPay(errand))) return this.confirmPeer(errand, body);
    const quote = this.payableQuote(errand);
    if (await this.users.isServerPaused(userId)) throw new AppError("SERVICE_UNAVAILABLE", "서버 멈춤이라 결제를 시작하지 않는다");
    if (errand.status !== "awaiting_confirm" && errand.status !== "running" && errand.status !== "failed" && errand.status !== "blocked") throw new AppError("CONSENT_INVALID", "지금은 확인할 수 없는 상태다");

    try {
      await this.consent.consume(body.consentToken, { userId, errandId, payloadHash: this.cards.payloadHash(errand, "pay"), action: "pay" });
    } catch (e) {
      if (e instanceof AppError && e.code === "CONSENT_USED") return this.replayConfirm(errand, quote);
      // 중고 결제 카드는 성사 제안과 함께 market이 만든다 (새 카드도 market 몫): 일반 새 카드를 대신 만들지 않는다
      if (e instanceof AppError && e.code === "CONSENT_EXPIRED" && errand.serviceId !== MARKET_SERVICE_ID && (errand.status === "awaiting_confirm" || errand.status === "failed")) return this.freshCard(errand, quote, null, "expired");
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
    const serviceId = errand.serviceId ?? "";
    if (serviceId === MARKET_SERVICE_ID) return this.confirmMarketPay(errand, stored, serviceId);
    const calls = this.connectorCalls();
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
    return this.preflightAndSign(errand, stored, serviceId);
  }

  /**
   * 중고 구매자 결제: 연결이 없어 견적을 다시 받지 않는다. 대신 카드에 보인 값(견적의 금액, 해시)이 심부름에 적힌 금액과 같은지 본다
   * (성사 가격은 market이 정한 MarketTerms의 값이다). 해시가 MarketTerms의 것과 같은지는 체인이 결제 때 같은 해시를 기록해 판정에서 다시 맞춘다.
   */
  private async confirmMarketPay(errand: ErrandRecord, stored: StoredQuote, serviceId: string): Promise<ConfirmResponse> {
    if (errand.amountAokrw === null || errand.amountAokrw !== BigInt(stored.amountAokrw) || !/^0x[0-9a-fA-F]{64}$/.test(stored.quoteHash)) {
      throw new AppError("INTERNAL", "중고 결제 견적의 금액이나 해시가 심부름과 다르다");
    }
    return this.preflightAndSign(errand, stored, serviceId);
  }

  /** 3, 4. 잔액, dry run, 서명 지시 (연결 견적 확인 뒤, 중고는 바로). */
  private async preflightAndSign(errand: ErrandRecord, stored: StoredQuote, serviceId: string): Promise<ConfirmResponse> {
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
    // 견적 해시 조건: 눌린 사이 견적이 바뀌었으면(옵션 바꾸기, 새 카드) 옛 견적으로 서명을 열지 않고 지금 심부름으로 새 카드를 낸다
    if (!(await this.toRunning(errand, { quoteHash: stored.quoteHash }))) {
      const current = await this.mustGet(errand.id);
      return this.freshCard(current, this.payableQuote(current), null, "expired");
    }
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

  // ---------------------------------------------------------------- 구독 (subscription.md)

  private startPlanOf(errand: ErrandRecord): SubscriptionPlan | undefined {
    if (errand.kind !== "subscription_charge") return undefined;
    return StoredQuoteSchema.safeParse(errand.quote).data?.subscriptionPlan;
  }

  /**
   * 구독 시작 카드 (Recurring 보드): 무엇을 언제 얼마나 오래 하는지 보이고 "정하고 시작"이 그 서비스 한도 서명으로 간다 (Q-28: Grant 시트 없이 카드 confirm).
   * 심부름 행은 이 카드의 자리이고(결제 아님), 한도 서명이 체인에서 확인되면 끝나며 구독 행은 subscriptions가 만든다 (`errand.confirmed`).
   * 주기는 주 단위만 (보드가 있다). 카드는 호출한 쪽이 대화에 싣는다.
   */
  async draftSubscriptionStart(input: { userId: string; serviceId: string; serviceName?: string; plan: SubscriptionPlan }): Promise<{ errand: ErrandRecord; card: ConfirmCard }> {
    if (await this.users.isServerPaused(input.userId)) throw new AppError("SERVICE_UNAVAILABLE", "서버 멈춤이라 카드를 만들지 않는다");
    const plan = SubscriptionPlanSchema.parse(input.plan);
    if (plan.periodSec !== WEEK_SEC) throw new AppError("VALIDATION", "지금은 매주 구독만 걸 수 있다", { field: "periodSec" });
    if (BigInt(plan.amountAokrw) <= 0n) throw new AppError("VALIDATION", "0원은 결제할 수 없다", { field: "amountAokrw" });
    if (plan.endsAtMs !== undefined && plan.endsAtMs <= plan.firstAtMs) throw new AppError("VALIDATION", "끝나는 날이 첫 회차보다 앞이다", { field: "endsAtMs" });
    const serviceName = input.serviceName ?? "구독 서비스";
    const stored: StoredQuote = {
      title: plan.label + " 구독",
      serviceName,
      amountAokrw: plan.amountAokrw,
      quoteHash: keccak256(toBytes(JSON.stringify(plan))),
      offerRef: plan.productId,
      subscriptionPlan: plan,
      lines: [{ label: plan.productName, qty: 1, unitAokrw: plan.amountAokrw, amountAokrw: plan.amountAokrw }],
    };
    const created = await this.errands.create({ userId: input.userId, kind: "subscription_charge", serviceId: input.serviceId, amountAokrw: BigInt(plan.amountAokrw), quote: stored });
    await this.errands.applyEvent(created.id, { type: "planning_started", source: "server" });
    const card = await this.issueCard(created.id);
    return { errand: await this.mustGet(created.id), card };
  }

  /** 시작 카드의 확인: 한도 토큰 검사 -> 이미 맞는 한도면 서명 없이 시작, 아니면 한도 서명 지시. 같은 토큰을 다시 누르면 첫 결과. */
  private async confirmSubscriptionStart(errand: ErrandRecord, plan: SubscriptionPlan, body: { consentToken: string }): Promise<ConfirmResponse> {
    if (await this.users.isServerPaused(errand.userId)) throw new AppError("SERVICE_UNAVAILABLE", "서버 멈춤이라 구독을 시작하지 않는다");
    if (errand.status === "done") return { next: "done" }; // 이미 시작했다: 같은 카드를 다시 눌러도 첫 결과
    if (errand.status !== "awaiting_confirm" && errand.status !== "running" && errand.status !== "failed") throw new AppError("CONSENT_INVALID", "지금은 확인할 수 없는 상태다");
    try {
      await this.consent.consume(body.consentToken, { userId: errand.userId, errandId: errand.id, payloadHash: this.cards.payloadHash(errand, "limit"), action: "limit" });
    } catch (e) {
      if (e instanceof AppError && e.code === "CONSENT_USED") {
        if (errand.status === "awaiting_confirm") {
          const last = ConfirmCardSchema.safeParse(errand.lastCard);
          if (last.success && (await this.consent.hasLive(errand.id, "limit")) && last.data.consentToken !== undefined) return { next: "new_card", card: last.data };
        }
        return this.startSubscriptionSign(errand, plan);
      }
      if (e instanceof AppError && e.code === "CONSENT_EXPIRED" && (errand.status === "awaiting_confirm" || errand.status === "failed")) {
        const card = await this.issueCard(errand.id);
        await this.publish(errand.userId, { type: "confirm_card", card });
        return { next: "new_card", card };
      }
      throw e;
    }
    if (errand.status !== "awaiting_confirm") throw new AppError("CONSENT_INVALID", "지금은 확인할 수 없는 상태다");
    return this.startSubscriptionSign(errand, plan);
  }

  /** 서비스 한도가 이미 이 계획을 받아 주면(켜짐, 한 번에와 기간 한도가 한 회차 이상, 기간이 주기 이내, 끝나는 날) 서명 없이 시작한다. */
  private limitCovers(status: Awaited<ReturnType<PaymentService["serviceStatus"]>>, plan: SubscriptionPlan): boolean {
    const amount = BigInt(plan.amountAokrw);
    const last = planLastRoundMs(plan);
    return (
      status.enabled &&
      status.periodLimit >= amount &&
      (status.perTxCap === 0n || status.perTxCap >= amount) &&
      status.windowSec > 0 &&
      status.windowSec <= plan.periodSec &&
      (status.expiresAtMs === 0 || (last !== undefined && status.expiresAtMs >= last))
    );
  }

  private async startSubscriptionSign(errand: ErrandRecord, plan: SubscriptionPlan): Promise<ConfirmResponse> {
    const wallet = await this.users.walletOf(errand.userId);
    const serviceId = errand.serviceId ?? "";
    // 서명이 이미 열렸으면 그 판정부터 (사이에 승인됐을 수 있다)
    if (errand.status === "running" && (await this.settleSubscriptionStart(errand, plan))) return { next: "done" };
    const current = await this.mustGet(errand.id);
    if (current.status === "done") return { next: "done" };
    await this.toRunning(current);
    if (this.limitCovers(await this.payment.serviceStatus(wallet, serviceId), plan)) {
      await this.finishSubscriptionStart(await this.mustGet(errand.id), plan);
      return { next: "done" };
    }
    const last = planLastRoundMs(plan);
    const amount = BigInt(plan.amountAokrw);
    const target = await this.signTarget(errand.userId);
    let step: SignStep | undefined;
    try {
      for (let round = 0; round < 20 && step === undefined; round += 1) {
        const made = await this.payment.buildServiceLimitSign({
          serviceId,
          enabled: true,
          perTxCap: amount,
          periodLimit: amount,
          windowSec: plan.periodSec,
          expiresAtMs: last ?? 0,
          idempotencyKey: "sub-start:" + errand.id + (round === 0 ? "" : ":r" + round),
          // 서명 창 제목은 서비스 이름, 줄 이름은 PermEdit 보드의 칸 이름 (시안 없는 글을 만들지 않는다)
          title: StoredQuoteSchema.parse(errand.quote).serviceName,
          summary: [
            { label: "한 번에 쓸 돈", value: formatWon(amount) + "까지" },
            { label: "합쳐서 쓸 돈", value: formatWon(amount) + "까지" },
            ...(last === undefined ? [] : [{ label: "끝나는 날", value: formatKstDate(last) + "까지" }]),
          ],
          ...target,
        });
        const status = made.sign.mode === "request" ? await this.payment.signingStatus(made.sign.requestId) : "pending";
        if (status !== "rejected" && status !== "expired") step = made;
      }
      if (step === undefined) throw new AppError("POUCHI_BUSY", "서명 요청을 새로 만들 수 없다");
    } catch (e) {
      if ((await this.mustGet(errand.id)).status === "running") await this.errands.applyEvent(errand.id, { type: "failed", source: "server", code: codeOf(e) });
      throw e;
    }
    if (step.sign.mode === "request") {
      await this.errands.setSignRequest(errand.id, step.sign.requestId);
      await this.jobs.enqueue(JOB_SIGN_WATCH, errand.id + ":" + step.sign.expiresAtMs, { errandId: errand.id, attempt: 0 } satisfies SignWatchPayload, new Date(step.sign.expiresAtMs + 1_000));
    }
    return { next: "sign", step };
  }

  /**
   * 한도 서명 뒤 판정: 체인의 서비스 한도가 계획을 받아 주면 시작 카드를 끝낸다 (구독 행은 `errand.confirmed`를 받은 subscriptions가 만든다).
   * 서명이 거절, 기한 지남으로 끝났으면 실패 (사람이 같은 카드를 다시 누른다). 아직 모르면 그대로 (false).
   */
  private async settleSubscriptionStart(errand: ErrandRecord, plan: SubscriptionPlan): Promise<boolean> {
    if (errand.status === "done") return true;
    if (errand.status !== "running") return false;
    const wallet = await this.users.walletOf(errand.userId);
    if (this.limitCovers(await this.payment.serviceStatus(wallet, errand.serviceId ?? ""), plan)) {
      await this.finishSubscriptionStart(errand, plan);
      return true;
    }
    if (errand.signRequestId != null) {
      const status = await this.payment.signingStatus(errand.signRequestId).catch(() => "pending" as const);
      if (status === "rejected" || status === "expired") await this.errands.applyEvent(errand.id, { type: "failed", source: "server", code: "POUCHI_USER_CANCELLED" });
    }
    return false;
  }

  private async finishSubscriptionStart(errand: ErrandRecord, plan: SubscriptionPlan): Promise<void> {
    const applied = await this.errands.applyEvent(errand.id, { type: "external_done", source: "server", payload: { subscriptionStart: true } });
    if (!applied.applied) return;
    await this.events.emitAsync(EVENTS.errandConfirmed, { userId: errand.userId, errandId: errand.id, what: "subscription_start", serviceId: errand.serviceId ?? "", plan } satisfies ErrandConfirmedEvent);
    await this.publish(errand.userId, { type: "errand", errand: this.cards.view(await this.mustGet(errand.id)) });
  }

  /**
   * 구독 회차 하나의 확인 카드 (subscriptions의 `subscription.tick`이 부른다): 회차 심부름을 만들고(`subscription_charge`, 연결의 회차 견적) 카드를 대화에 싣는다.
   * 회차는 사용자가 한 번 누르기 전에는 결제되지 않는다 (Y-06). 가격이 올랐으면 "올랐어용"을 먼저 말한다. 구독처가 끝났으면(`SERVICE_UNAVAILABLE`) 던진다.
   */
  async createRound(input: { userId: string; serviceId: string; subscriptionId: string; round: number; atMs: number; nextAtMs: number | null; plan: SubscriptionPlan; serviceName?: string }): Promise<{ errand: ErrandRecord; card: ConfirmCard; priceUp: boolean }> {
    const params = { kind: "subscription_charge", subscriptionId: input.subscriptionId, round: input.round };
    const quote = await this.connectorCalls().quote(input.userId, input.serviceId, input.plan.productId, params);
    const serviceName = input.serviceName ?? "구독 서비스";
    const stored: StoredQuote = {
      title: input.plan.productName + " " + String(input.round) + "회차",
      serviceName,
      amountAokrw: quote.amountAokrw.toString(),
      quoteHash: quote.quoteHash,
      expiresAtMs: quote.expiresAtMs,
      offerRef: quote.offerRef,
      searchOfferRef: input.plan.productId,
      quoteParams: params,
      lines: quote.lines.map((l) => ({ label: l.label, qty: l.qty, unitAokrw: l.unitAokrw.toString(), amountAokrw: l.amountAokrw.toString() })),
      subscription: { subscriptionId: input.subscriptionId, round: input.round, atMs: input.atMs, nextAtMs: input.nextAtMs, label: input.plan.label, productName: input.plan.productName },
    };
    const { errand, card } = await this.draft({ userId: input.userId, kind: "subscription_charge", serviceId: input.serviceId, quote: stored });
    const priceUp = quote.amountAokrw > BigInt(input.plan.amountAokrw);
    if (priceUp) await this.publish(input.userId, { type: "say", messageId: uuidv7(), text: PRICE_UP_TEXT, errandId: errand.id });
    await this.publish(input.userId, { type: "confirm_card", card });
    return { errand, card, priceUp };
  }

  /** 안 누른 회차를 건너뛴다 (`subscription.expire_round`): 확인 기다림이나 막힘이면 `cancelled`. 이미 누른(서명 중, 결제됨) 회차는 건드리지 않는다. 건너뛰었으면 true. */
  async expireRound(errandId: string): Promise<boolean> {
    const errand = await this.errands.find(errandId);
    if (errand === null || errand.kind !== "subscription_charge") return false;
    if (errand.status !== "awaiting_confirm" && errand.status !== "blocked") return false;
    await this.errands.applyEvent(errandId, { type: "declined", source: "job" });
    return true;
  }

  // ---------------------------------------------------------------- 예약: 자리 보류, 환불 기한

  /**
   * 예약 견적에 환불 기한을 붙인다 (연결의 견적 취소 정책, 방문 24시간 전). 견적에 이미 실려 있으면 그것을 쓰고, 없으면 견적을 한 번 더 불러 읽기만 한다 (해시와 금액은 카드의 것 그대로).
   */
  private async withRefundDeadline(userId: string, serviceId: string, stored: StoredQuote): Promise<StoredQuote> {
    // 호출한 쪽이 견적의 취소 정책을 견적에 실어 주면(refundDeadlineMs) 다시 부르지 않는다
    if (stored.refundDeadlineMs !== undefined) return stored;
    // 기한을 모르면 카드를 만들지 않는다: 모른 채 취소 시트가 환불을 약속하는 쪽으로 기울면 안 된다
    const unknown = new AppError("SERVICE_UNAVAILABLE", "환불 기한을 확인하지 못해 예약 카드를 만들지 않는다");
    if (stored.quoteParams === undefined) throw unknown;
    let until: number | null | undefined;
    try {
      until = (await this.connectorCalls().quote(userId, serviceId, stored.searchOfferRef ?? stored.offerRef ?? "", stored.quoteParams)).cancelPolicy?.refundableUntilMs;
    } catch {
      throw unknown;
    }
    if (until === null || until === undefined) throw unknown;
    return { ...stored, refundDeadlineMs: until };
  }

  /**
   * 예약 자리를 잡아 둔다 (결제 전, 10분). 같은 심부름과 견적은 같은 보류고, 놓은 보류는 새로 잡는다 (사람이 다시 누를 때).
   * 보류가 끝나는 시각에 `errand.hold_expire`가 건다: 아직 결제 전이면 보류를 놓는다.
   */
  private async holdSeat(errand: ErrandRecord, stored: StoredQuote): Promise<{ reheld: boolean }> {
    if (errand.kind !== "reservation") return { reheld: false };
    const calls = this.connectorCalls();
    // 이미 놓였거나 만료된 보류를 다시 잡는 것인가 (사용자에게 "자리를 다시 확인할게용"을 말해도 되는 때): 잡기 전에 연결의 보류 상태를 본다
    const before = await calls.status(errand.userId, errand.serviceId ?? "", errand.id).catch(() => undefined);
    const reheld = before !== undefined && (before.substep === undefined || (before.nextStepAtMs !== undefined && before.nextStepAtMs <= this.clock.nowMs()));
    const hold = await calls.hold(errand.userId, errand.serviceId ?? "", errand.id, this.portQuote(stored));
    await this.jobs.enqueue(JOB_HOLD_EXPIRE, errand.id + ":" + hold.expiresAtMs, { errandId: errand.id, expiresAtMs: hold.expiresAtMs } satisfies HoldExpirePayload, new Date(hold.expiresAtMs));
    return { reheld };
  }

  /**
   * `errand.hold_expire` 작업: 보류 시각이 지났는데 결제 전이면(카드를 안 누름, 막힘, 서명 전 실패) 보류를 놓는다 (연결 `cancel`, 돌려줄 돈 없음).
   * 결제 중이거나 결제된 심부름은 건드리지 않는다. 그 사이 다시 잡은 보류(더 늦은 만료)도 놓지 않는다. 사람이 다시 누르면 새로 잡는다 (confirm, 새 카드).
   */
  async expireHold(errandId: string, expiresAtMs: number): Promise<void> {
    const errand = await this.errands.find(errandId);
    if (errand === null || errand.kind !== "reservation") return;
    if (errand.status !== "awaiting_confirm" && errand.status !== "blocked" && errand.status !== "failed" && errand.status !== "planning") return;
    // 결제가 나갔으면(접수된 예약) 놓지 않는다: 연결의 "held"는 접수 뒤 가게 확인 대기 단계 이름이기도 하다
    if ((await this.errands.eventsOf(errandId)).some((e) => e.type === "paid")) return;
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
    // agents 행의 id를 힌트로 쓴다 (서버를 재시작해 메모리 캐시가 비어도 오래된 등록을 창 읽기로 찾지 않게). 못 읽으면 줄만 빠진다.
    const agentIds = await this.agents?.agentIdsOf(errand.userId).catch(() => undefined);
    const perTx = await this.payment.perTxLimit(wallet ?? (await this.users.walletOf(errand.userId)), errand.serviceId ?? "", agentIds);
    return perTx > 0n ? { perTxLimitAokrw: perTx } : {};
  }

  /** 서명 지시로 넘어가는 사건 (`consent_used`): 확인 기다림, 또는 실패한 카드를 다시 누름. 이미 running이면 그대로. */
  private async toRunning(errand: ErrandRecord, guard?: { quoteHash: string }): Promise<boolean> {
    if (errand.status !== "awaiting_confirm" && errand.status !== "failed") return true;
    const { applied } = await this.errands.applyEvent(errand.id, { type: "consent_used", source: "user", substep: "signing" }, guard);
    return applied;
  }

  // ---------------------------------------------------------------- 서명 결과 (판정)

  /**
   * `POST /errands/:id/confirm/complete`. 앱이 준 해시와 핸들은 찾는 길일 뿐이고 판정은 체인 영수증과 로그로만 한다.
   * 결과가 아직 모르면 상태를 그대로 둔다 ("확인하는 중"): 새 결제를 만들지 않는다.
   */
  async complete(userId: string, errandId: string, body: { result: { resultHandle?: string; txHash?: string } }): Promise<{ errand: ErrandView }> {
    const errand = await this.errands.get(userId, errandId);
    const startPlan = this.startPlanOf(errand);
    if (startPlan !== undefined) {
      if (errand.status === "awaiting_confirm") throw new AppError("VALIDATION", "아직 서명 전이다");
      await this.settleSubscriptionStart(errand, startPlan);
      return { errand: this.cards.view(await this.mustGet(errandId)) };
    }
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
      // 승인은 됐는데 체인이 아직 확인하지 않았다 (DR-43): 서명 화면을 떠났어도 같은 카드가 "확인하는 중"으로 바뀐다. 다른 줄은 더하지 않는다
      await this.publish(errand.userId, { type: "live_card", live: this.cards.live(await this.mustGet(errand.id), "checking") });
    }
  }

  /**
   * 결제가 확인된 뒤 한 번만: 영수증을 남기고, 구독 회차가 아니면 연결에 접수(`place`)하고, 진행 카드를 낸다.
   * 접수는 세부 단계 자리를 먼저 잡은 쪽만 한다 (complete와 체인 로그 작업이 동시에 와도 한 번).
   * 접수가 실패하면 환불 길로 간다: 돈이 이미 나갔다 (stop-and-refund.md).
   */
  private async afterPaid(errand: ErrandRecord, stored: StoredQuote, wallet: Address, judged: Extract<Judgement, { outcome: "confirmed" }>, firstApply: boolean): Promise<void> {
    await this.saveReceipt(errand, stored, wallet, judged);
    // 중고 결제: 접수할 연결이 없다. market이 `paid` 사건(errand.changed)을 보고 에스크로를 연다
    if (errand.serviceId === MARKET_SERVICE_ID) return;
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
    const startPlan = this.startPlanOf(errand);
    if (startPlan !== undefined) {
      // 구독 시작 카드: 한도 서명이 체인에서 확인됐는지 본다 (아직이면 잠시 뒤 다시)
      const settled = await this.settleSubscriptionStart(errand, startPlan);
      if (!settled && attempt < SIGN_WATCH_MAX) await this.jobs.enqueue(JOB_SIGN_WATCH, errand.id + ":w" + (attempt + 1), { errandId: errand.id, attempt: attempt + 1 } satisfies SignWatchPayload, new Date(this.clock.nowMs() + SIGN_WATCH_EVERY_MS));
      return;
    }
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
    // 가게가 예약을 확인했다 (DR-41): 진행 카드가 "예약 됨"으로 바뀌고, 처음 확인한 때만 용이 말이 붙는다 (다음 단계 upcoming에서는 카드만 같은 자리에서)
    if (errand.kind === "reservation" && (errand.substep === "confirmed_by_shop" || errand.substep === "upcoming")) {
      const stored = StoredQuoteSchema.safeParse(errand.quote);
      if (errand.substep === "confirmed_by_shop" && stored.success) await this.publish(errand.userId, { type: "say", messageId: uuidv7(), text: storeConfirmedText(shopNameOf(stored.data)), errandId: errand.id });
      await this.publish(errand.userId, { type: "live_card", live: this.cards.live(errand, "confirmed") });
    } else {
      await this.publish(errand.userId, { type: "live_card", live: this.cards.live(errand, "waiting", errand.substep, await this.liveExtras(errand)) });
    }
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
    if (errand === null || errand.serviceId === MARKET_SERVICE_ID || errand.status !== "waiting_external" || errand.substep === null || errand.substep === "placing" || errand.substep === "cancel_requested") return;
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
    // 중고 구매 결제도 같은 판정 길이다 (paid, refunded를 적용하면 market이 errand.changed로 이어 받는다). 구하기 초안(견적 없음)에는 결제가 없다
    if (!PAY_CONFIRM_KINDS.includes(errand.kind) || (errand.kind === "buy" && !this.isMarketPay(errand))) return;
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
   * `POST /errands/:id/answer`: 사용자가 카드에서 고른 답 (확인 토큰 없음, 돈과 전화는 여기서 시작하지 않는다: 확인 카드가 유일한 입구).
   * - 환불 전화(`call_refund`): 통화 중 물음(`running`)의 `allow`, `deny`는 calls의 `answerAsk`, 환불 확인(`waiting_external.refund_pending`)의 `received`, `not_yet`은 `answerRefundCheck`.
   *   같은 답을 다시 눌렀을 때(첫 결과 그대로)는 답을 기록한 사건(`progressed`)으로 알아본다. 답 몸에 물음 id가 없어 "같은 답, 60초 안"으로 본다 (위키 변경 필요).
   * - 그 밖의 전화 심부름: 이 길로 답하지 않는다.
   * - `needs_info`: 후보 카드의 `pick`(optionId는 사용자가 본 카드의 후보 id만)이나 글. 예약 후보면 고른 후보로 예약 카드까지 이어 간다(`continuePick`).
   *   그 밖에는 `planning`으로 돌아가고 `errand.answered` 사건으로 대화를 이어가는 쪽(agent)에 간다 (이 모듈은 agent를 import할 수 없다).
   */
  async answer(userId: string, errandId: string, body: { optionId: string; questionId?: string; seatClass?: string; slot?: string } | { text: string }): Promise<{ errand: ErrandView }> {
    const errand = await this.errands.get(userId, errandId);
    if (errand.kind === "call_refund") return this.answerRefundCall(errand, body);
    if (errand.kind === "call_shop") throw new AppError("VALIDATION", "전화 심부름의 물음에는 이 길로 답하지 않는다");
    return this.answerNeedsInfo(errand, body);
  }

  private async answerRefundCall(errand: ErrandRecord, body: { optionId: string; questionId?: string } | { text: string }): Promise<{ errand: ErrandView }> {
    if (!("optionId" in body)) throw new AppError("VALIDATION", "버튼으로만 답할 수 있다", { field: "optionId" });
    const optionId = body.optionId;
    // 같은 답의 반복 판단은 물음마다 따로 (두 물음에 같은 allow가 와도 서로 첫 결과로 치지 않는다)
    const answerKey = body.questionId === undefined ? optionId : optionId + ":" + body.questionId;
    const view = async (): Promise<{ errand: ErrandView }> => ({ errand: this.cards.view(await this.mustGet(errand.id)) });
    const isCheck = errand.status === "waiting_external" && errand.substep === "refund_pending";
    const isAsk = errand.status === "running";
    // 같은 답을 이미 처리했다: 첫 결과를 그대로 (새 실행도, 오류도 아니다)
    if (await this.sameAnswerRecently(errand.id, isCheck ? "refundCheck" : "refundAsk", answerKey)) return view();
    if (errand.status === "done" && optionId === "received") return view();
    if (!isAsk && !isCheck) throw new AppError("VALIDATION", "지금은 답할 수 없다 (" + errand.status + ")");
    try {
      if (isCheck) await this.refundCalls.answerRefundCheck(errand.userId, errand.id, optionId);
      else await this.refundCalls.answerAsk(errand.userId, errand.id, optionId, body.questionId);
    } catch (e) {
      // 동시에 두 번 눌렀다: 먼저 이긴 쪽의 기록이 있으면 그 결과
      if (codeOf(e) === "VALIDATION" && (await this.sameAnswerRecently(errand.id, isCheck ? "refundCheck" : "refundAsk", answerKey))) return view();
      throw e;
    }
    const current = await this.mustGet(errand.id);
    // 답을 기록한다 (진행 사건, 상태와 세부 단계는 그대로): 환불 확인은 `received`로 끝났으면 기록할 상태가 없다
    if (current.status === "running" || current.status === "waiting_external") {
      await this.errands.applyEvent(errand.id, {
        type: "progressed",
        source: "user",
        ...(current.substep === null ? {} : { substep: current.substep }),
        payload: { [isCheck ? "refundCheck" : "refundAsk"]: answerKey, atMs: this.clock.nowMs() },
      });
    }
    return view();
  }

  /** 같은 종류의 답을 같은 값으로 60초 안에 이미 처리했나 (`progressed` 사건 기록). */
  private async sameAnswerRecently(errandId: string, key: "refundAsk" | "refundCheck", optionId: string): Promise<boolean> {
    const prior = await this.errands.lastAnswerRecord(errandId, key);
    return prior !== null && prior.value === optionId && this.clock.nowMs() - prior.atMs <= ASK_ANSWER_WINDOW_MS;
  }

  private async answerNeedsInfo(errand: ErrandRecord, body: { optionId: string; seatClass?: string; slot?: string } | { text: string }): Promise<{ errand: ErrandView }> {
    const errandId = errand.id;
    const userId = errand.userId;
    const picked = "optionId" in body ? body.optionId : undefined;
    const seatClass = "optionId" in body ? body.seatClass : undefined;
    // 좌석 등급은 열차 후보에만 있다 (식당 후보에 오면 보내지 않은 것으로 두지 않고 거절한다)
    if (seatClass !== undefined && errand.kind !== "train") throw new AppError("VALIDATION", "좌석 등급은 열차 후보에만 있다", { field: "seatClass" });
    // 시간대는 식당 후보에만 있다
    const slot = "optionId" in body ? body.slot : undefined;
    if (slot !== undefined && errand.kind !== "reservation") throw new AppError("VALIDATION", "시간대는 식당 후보에만 있다", { field: "slot" });
    if (errand.status !== "needs_info") {
      // 같은 후보를 다시 눌렀다: 첫 결과를 그대로
      if (picked !== undefined) {
        const first = await this.errands.lastPayload(errandId, "info_answered");
        if (first !== null && first["optionId"] === picked) {
          // 첫 고르기와 다른 등급이면 첫 결과를 돌려주지 않는다 (사용자가 본 값과 다른 심부름을 200으로 주지 않는다)
          if ((first["seatClass"] ?? undefined) !== seatClass) throw new AppError("VALIDATION", "이미 다른 좌석 등급으로 골랐다", { field: "seatClass" });
          if ((first["slot"] ?? undefined) !== slot) throw new AppError("VALIDATION", "이미 다른 시간으로 골랐다", { field: "slot" });
          const next = (await this.errands.lastPayload(errandId, "declined"))?.["pickedErrandId"];
          return { errand: this.cards.view(typeof next === "string" ? await this.mustGet(next) : await this.mustGet(errandId)) };
        }
      }
      throw new AppError("VALIDATION", "지금은 답할 수 없다 (" + errand.status + ")");
    }
    // 사용자가 본 카드의 후보만 고를 수 있다 (아무 optionId나 받지 않는다)
    let option: { id: string; title: string } | undefined;
    if (picked !== undefined) {
      const card = ConfirmCardSchema.safeParse(errand.lastCard);
      const found = card.success ? card.data.options?.find((o) => o.id === picked) : undefined;
      if (found === undefined) throw new AppError("VALIDATION", "카드에 없는 후보다", { field: "optionId" });
      option = { id: found.id, title: found.title ?? "" };
    }
    try {
      await this.errands.applyEvent(errandId, { type: "info_answered", source: "user", ...(picked === undefined ? {} : { payload: { optionId: picked, ...(seatClass === undefined ? {} : { seatClass }), ...(slot === undefined ? {} : { slot }) } }) });
    } catch (e) {
      // 동시에 두 번 눌렀다: 먼저 이긴 쪽이 이미 옮겼다
      const now = await this.mustGet(errandId);
      if (picked !== undefined && now.status !== "needs_info") return this.answerNeedsInfo(now, body);
      throw e;
    }
    if (option !== undefined && errand.kind === "reservation") {
      const next = await this.continuePick(await this.mustGet(errandId), option, slot);
      if (next !== null) return { errand: this.cards.view(next) };
    }
    if (option !== undefined && errand.kind === "train") {
      const next = await this.continueTrainPick(await this.mustGet(errandId), option, seatClass);
      if (next !== null) return { errand: this.cards.view(next) };
    }
    await this.events.emitAsync(EVENTS.errandAnswered, { userId, errandId, answer: body } satisfies ErrandAnsweredEvent);
    return { errand: this.cards.view(await this.mustGet(errandId)) };
  }

  /**
   * 열차를 골랐다 (TrainPick의 `pick`): 고른 열차의 좌석 등급과 값을 연결에서 지금 다시 받아(사용자가 누른 새 요청이다, 재시도가 아니다) 가장 싼 자리로
   * 견적을 받고 열차 심부름 초안과 확인 카드를 낸다. 돈은 여기서 나가지 않는다: 확인 카드(토큰)를 사용자가 눌러야 결제가 시작된다.
   * 문맥이 없으면 null (agent가 이어 간다). 카드가 나오면 후보 고르기 심부름은 그만두고(`declined`, 새 심부름 id를 적는다) 새 심부름을 돌려준다.
   * `seatClass`(세부 시트에서 고른 등급)가 있으면 그 등급으로, 없으면 가장 싼 자리로: 두 경우 모두 고르는 때 연결의 값을 새로 읽고, 고른 등급이 없거나 매진이면 다른 등급으로 바꾸지 않고
   * 그 고르기를 실패시킨다 (값이 사용자가 본 것과 달라지지 않게). 값은 확인 카드에서 한 번 더 보인다.
   * 이 열차를 못 잡으면(매진, 견적 실패) 그 고르기만 실패하고 후보 카드는 다시 고를 수 있게 `needs_info`로 되돌린다 (다른 열차를 고를 수 있다).
   */
  private async continueTrainPick(errand: ErrandRecord, option: { id: string; title: string }, seatClass?: string): Promise<ErrandRecord | null> {
    const ctx = TrainPickContextSchema.safeParse(errand.quote);
    const cand = ctx.success ? ctx.data.trainPick.candidates.find((c) => c.id === option.id) : undefined;
    if (!ctx.success || cand === undefined) return null;
    const { payServiceId, seatCount, together } = ctx.data.trainPick;
    let made: { errand: ErrandRecord; card: ConfirmCard };
    try {
      const getOffer = (this.connectors as Partial<Pick<ConnectorsService, "getOffer">>).getOffer;
      if (getOffer === undefined) throw new AppError("SERVICE_UNAVAILABLE", "연결 모듈에 getOffer가 아직 없다");
      const offer = await getOffer.call(this.connectors, errand.userId, cand.serviceId as never, cand.offerRef);
      const priced = (offer.options ?? []).filter((o) => o.priceAokrw !== undefined);
      let chosen: NonNullable<typeof offer.options>[number] | undefined;
      if (seatClass !== undefined) {
        chosen = priced.find((o) => o.id === seatClass);
        if (chosen === undefined) throw new AppError("VALIDATION", "그 열차에 없는 좌석 등급이다", { field: "seatClass" });
        if (!chosen.available) throw new AppError("OFFER_SOLD_OUT", "그 좌석 등급은 매진이다");
      } else {
        chosen = priced.filter((o) => o.available).reduce<NonNullable<typeof offer.options>[number] | undefined>((best, o) => (best === undefined || (o.priceAokrw ?? 0n) < (best.priceAokrw ?? 0n) ? o : best), undefined);
        if (chosen === undefined) throw new AppError("OFFER_SOLD_OUT", "그 열차는 매진이다");
      }
      const params = { kind: "train", seatClass: chosen.id, seatCount, together };
      const fresh = await this.connectorCalls().quote(errand.userId, payServiceId, cand.offerRef, params);
      const serviceName = SERVICE_LABELS[payServiceId] ?? "서비스";
      const stored: StoredQuote = {
        title: cand.title.slice(0, 60),
        sub: serviceName,
        serviceName,
        amountAokrw: fresh.amountAokrw.toString(10),
        quoteHash: fresh.quoteHash,
        offerRef: fresh.offerRef,
        searchOfferRef: cand.offerRef,
        quoteParams: params,
        payeeLabel: cand.title.slice(0, 60) + " (" + serviceName + ")",
        expiresAtMs: fresh.expiresAtMs,
        lines: fresh.lines.map((l) => ({ label: l.label, qty: l.qty, unitAokrw: l.unitAokrw.toString(10), amountAokrw: l.amountAokrw.toString(10) })),
      };
      made = await this.draft({ userId: errand.userId, kind: "train", serviceId: payServiceId, quote: stored, parentId: errand.id });
    } catch (e) {
      // 후보 카드는 살려 둔다: 누른 답(`info_answered`)을 되돌려 다른 열차를 고를 수 있게 한다
      await this.errands.applyEvent(errand.id, { type: "info_asked", source: "server" }).catch((err: unknown) => this.logger.warn("열차 후보 카드를 되살리지 못했다 errand=" + errand.id + " " + (err instanceof Error ? err.name : "unknown")));
      throw e;
    }
    // 초안은 이미 만들어졌다: 고르기 심부름을 닫는 데 실패해도 새 심부름을 버리지 않는다 (기록만 남긴다)
    await this.errands.applyEvent(errand.id, { type: "declined", source: "server", payload: { pickedErrandId: made.errand.id } }).catch((err: unknown) => this.logger.warn("열차 고르기 심부름을 닫지 못했다 errand=" + errand.id + " " + (err instanceof Error ? err.name : "unknown")));
    await this.publish(errand.userId, { type: "confirm_card", card: made.card });
    return made.errand;
  }

  /**
   * 예약 후보를 골랐다 (ReserveOptions의 `pick`): 후보를 견적으로 받아 예약 심부름 초안(`draftReservation`, 자리 보류)과 확인 카드를 낸다.
   * 후보 검색의 문맥은 이 심부름의 견적 JSON `quoteParams`({kind: reservation, startAtMs, partySize})와 서비스 id다: 없으면 이어 갈 수 없어 null (agent가 이어 간다).
   * 카드가 나오면 원래 심부름은 그만두고(`declined`, 새 심부름 id를 적는다) 새 심부름을 돌려준다. 전화로 확인하는 가게와 자리 없음은
   * 새 초안을 접고 null (이 모듈은 agent를 부를 수 없어 `errand.answered` 사건으로 이어 가게 한다). 시간대(`slot`)를 골랐으면 그렇게 이어 가지 않는다
   * (agent가 후보의 원래 시각으로 예약하게 된다): 자리 없음은 OFFER_SOLD_OUT, 전화 확인 가게는 VALIDATION으로 거절하고 후보 카드를 되살린다.
   */
  private async continuePick(errand: ErrandRecord, option: { id: string; title: string }, slot?: string): Promise<ErrandRecord | null> {
    const ctx = ReservePickContextSchema.safeParse(errand.quote);
    const cand = ctx.success ? ctx.data.pick.candidates.find((c) => c.id === option.id) : undefined;
    if (!ctx.success || cand === undefined) return null;
    let startAtMs = cand.startAtMs;
    let made: Awaited<ReturnType<ErrandActionsService["draftReservation"]>>;
    try {
      if (slot !== undefined) {
        // 세부 시트에서 고른 시간대: 고르는 때 연결에서 그 시간대를 다시 읽는다. 시각은 클라이언트가 아니라 연결이 준 값만 쓴다 (없어졌거나 자리가 없으면 다른 시간으로 바꾸지 않고 거절)
        const getOffer = (this.connectors as Partial<Pick<ConnectorsService, "getOffer">>).getOffer;
        if (getOffer === undefined) throw new AppError("SERVICE_UNAVAILABLE", "연결 모듈에 getOffer가 아직 없다");
        const offer = await getOffer.call(this.connectors, errand.userId, cand.serviceId as never, cand.offerRef);
        const found = (offer.options ?? []).find((o) => o.id === slot && o.startAtMs !== undefined);
        if (found === undefined || found.startAtMs === undefined) throw new AppError("VALIDATION", "그 가게에 없는 시간이다", { field: "slot" });
        if (!found.available) throw new AppError("OFFER_SOLD_OUT", "그 시간은 자리가 없다");
        startAtMs = found.startAtMs;
      }
      const params = { kind: "reservation", startAtMs, partySize: ctx.data.pick.partySize } as Parameters<ConnectorCalls["quote"]>[3];
      const fresh = await this.connectorCalls().quote(errand.userId, cand.serviceId, cand.offerRef, params);
      const serviceName = SERVICE_LABELS[cand.serviceId] ?? "서비스";
      const stored: StoredQuote = {
        title: option.title.slice(0, 60),
        sub: serviceName,
        serviceName,
        amountAokrw: fresh.amountAokrw.toString(10),
        quoteHash: fresh.quoteHash,
        offerRef: fresh.offerRef,
        searchOfferRef: cand.offerRef,
        quoteParams: params,
        payeeLabel: option.title.slice(0, 60) + " (" + serviceName + ")",
        expiresAtMs: fresh.expiresAtMs,
        lines: fresh.lines.map((l) => ({ label: l.label, qty: l.qty, unitAokrw: l.unitAokrw.toString(10), amountAokrw: l.amountAokrw.toString(10) })),
      };
      made = await this.draftReservation({ userId: errand.userId, kind: "reservation", serviceId: cand.serviceId, quote: stored, parentId: errand.id });
      if (made.kind !== "card" && slot !== undefined) {
        // 시간대를 고른 고르기는 후보가 가진 원래 시각으로 이어 가지 않는다 (사용자가 고른 시간이 아니다): 새 초안을 접고 거절한다
        const draftId = made.errand.id;
        await this.errands.applyEvent(draftId, { type: "declined", source: "server" }).catch((err: unknown) => this.logger.warn("식당 초안을 접지 못했다 errand=" + draftId + " " + (err instanceof Error ? err.name : "unknown")));
        if (made.kind === "no_seat") throw new AppError("OFFER_SOLD_OUT", "그 시간은 자리가 없다");
        throw new AppError("VALIDATION", "전화로 확인하는 가게는 시간을 골라 예약할 수 없다", { field: "slot" });
      }
    } catch (e) {
      if (slot !== undefined) {
        // 시간대를 고른 고르기: 후보 카드는 살려 둔다 (열차와 같다). 누른 답(`info_answered`)을 되돌려 다른 시간이나 다른 가게를 고를 수 있게 한다
        await this.errands.applyEvent(errand.id, { type: "info_asked", source: "server" }).catch((err: unknown) => this.logger.warn("식당 후보 카드를 되살리지 못했다 errand=" + errand.id + " " + (err instanceof Error ? err.name : "unknown")));
        throw e;
      }
      // 견적을 못 받았다: 심부름을 실패로 두면 사람이 다시 시킬 수 있다 (자동 재시도는 없다)
      await this.errands.applyEvent(errand.id, { type: "failed", source: "server", code: codeOf(e) });
      throw e;
    }
    // 초안은 이미 만들어졌다: 뒤 기록이 실패해도 후보 카드를 되살리거나 심부름을 실패로 두지 않는다 (열차와 같다)
    if (made.kind !== "card") {
      await this.errands.applyEvent(made.errand.id, { type: "declined", source: "server" });
      return null;
    }
    await this.errands.applyEvent(errand.id, { type: "declined", source: "server", payload: { pickedErrandId: made.errand.id } });
    await this.publish(errand.userId, { type: "confirm_card", card: made.card });
    return made.errand;
  }

  /**
   * 예약 후보 카드를 낸다 (agent의 search_services가 후보 검색 뒤 부른다): 후보를 묻는 심부름(`needs_info`)의 마지막 카드로 남겨, 사용자가 후보를 눌렀을 때(`answer`) 사용자가 본 카드의 후보인지 알아본다.
   * 후보 문맥(`pick`)을 함께 주면 심부름의 견적 JSON에 적는다 (후보마다 서비스, 검색 후보 id, 시각, 인원은 하나). 카드는 호출한 쪽이 대화에 싣는다 (도구 결과의 card): 여기서 싣지 않아 두 번 나가지 않는다.
   */
  async issueReserveOptions(userId: string, containerErrandId: string, card: ConfirmCard, pick?: z.infer<typeof ReservePickContextSchema>["pick"]): Promise<ConfirmCard> {
    const errand = await this.errands.get(userId, containerErrandId);
    if (errand.kind !== "reservation" || errand.status !== "needs_info") throw new AppError("VALIDATION", "후보를 묻는 심부름이 아니다");
    const parsed = ConfirmCardSchema.parse(card);
    if (parsed.errandId !== errand.id || (parsed.options ?? []).length === 0) throw new AppError("VALIDATION", "이 심부름의 후보 카드가 아니다");
    const context = pick === undefined ? errand.quote : { pick };
    const known = ReservePickContextSchema.safeParse(context);
    if (!known.success) throw new AppError("VALIDATION", "후보 문맥이 없다");
    const ids = new Set(known.data.pick.candidates.map((c) => c.id));
    if (!(parsed.options ?? []).every((o) => ids.has(o.id))) throw new AppError("VALIDATION", "카드의 후보가 문맥에 없다");
    if (pick !== undefined) await this.errands.replaceQuote(errand.id, context, null);
    await this.errands.setLastCard(errand.id, parsed);
    return parsed;
  }

  /**
   * 열차 후보 카드를 낸다 (agent의 search_services가 열차 검색 뒤 부른다): `issueReserveOptions`와 같은 모양. 후보 문맥(`trainPick`)을 심부름 견적 JSON에 적고
   * 카드를 마지막 카드로 남겨, 사용자가 누른 열차가 이 카드의 것인지 `answer`가 알아본다. 카드는 호출한 쪽이 대화에 싣는다.
   */
  async issueTrainOptions(userId: string, containerErrandId: string, card: ConfirmCard, pick: z.infer<typeof TrainPickContextSchema>["trainPick"]): Promise<ConfirmCard> {
    const errand = await this.errands.get(userId, containerErrandId);
    if (errand.kind !== "train" || errand.status !== "needs_info") throw new AppError("VALIDATION", "열차를 묻는 심부름이 아니다");
    const parsed = ConfirmCardSchema.parse(card);
    if (parsed.errandId !== errand.id || (parsed.options ?? []).length === 0) throw new AppError("VALIDATION", "이 심부름의 열차 카드가 아니다");
    const context = { trainPick: pick };
    const known = TrainPickContextSchema.safeParse(context);
    if (!known.success) throw new AppError("VALIDATION", "열차 문맥이 없다");
    const ids = new Set(known.data.trainPick.candidates.map((c) => c.id));
    if (!(parsed.options ?? []).every((o) => ids.has(o.id))) throw new AppError("VALIDATION", "카드의 열차가 문맥에 없다");
    await this.errands.replaceQuote(errand.id, context, null);
    await this.errands.setLastCard(errand.id, parsed);
    return parsed;
  }

  /**
   * `GET /errands/:id/options/:optionId`: 후보 줄의 세부 시트 글 (DR-63). 사용자가 아직 고를 수 있는 후보 카드(`needs_info`, 카드가 `lastCard`)의 후보만 열어 준다.
   * 연결의 값을 지금 다시 읽어 글로 쓴다 (카드에 세부를 싣지 않아 카드가 작고, 열 때의 자리와 값이 보인다). 읽기만 한다: 상태, 돈, 토큰을 건드리지 않는다.
   * 시트의 버튼은 후보 줄과 같은 `pick`이고 결제는 그 뒤 확인 카드에서만 시작한다.
   */
  async optionDetail(userId: string, errandId: string, optionId: string): Promise<OptionDetail> {
    const errand = await this.errands.get(userId, errandId);
    if (errand.status !== "needs_info") throw new AppError("VALIDATION", "지금은 후보를 볼 수 없다 (" + errand.status + ")");
    const card = ConfirmCardSchema.safeParse(errand.lastCard);
    const option = card.success ? card.data.options?.find((o) => o.id === optionId) : undefined;
    if (option === undefined) throw new AppError("VALIDATION", "카드에 없는 후보다", { field: "optionId" });
    const getOffer = (this.connectors as Partial<Pick<ConnectorsService, "getOffer">>).getOffer;
    if (getOffer === undefined) throw new AppError("SERVICE_UNAVAILABLE", "연결 모듈에 getOffer가 아직 없다");
    if (errand.kind === "reservation") {
      const ctx = ReservePickContextSchema.safeParse(errand.quote);
      const cand = ctx.success ? ctx.data.pick.candidates.find((c) => c.id === optionId) : undefined;
      if (cand === undefined) throw new AppError("VALIDATION", "후보 문맥이 없다");
      const offer = await getOffer.call(this.connectors, userId, cand.serviceId as never, cand.offerRef);
      return reserveDetail({ title: option.title ?? cand.shopName, offer, optionId, pickText: option.button.action.do === "pick" ? option.button.action.text : cand.shopName + "로 해 줘", candidateStartAtMs: cand.startAtMs });
    }
    if (errand.kind === "train") {
      const ctx = TrainPickContextSchema.safeParse(errand.quote);
      const cand = ctx.success ? ctx.data.trainPick.candidates.find((c) => c.id === optionId) : undefined;
      if (cand === undefined) throw new AppError("VALIDATION", "후보 문맥이 없다");
      const offer = await getOffer.call(this.connectors, userId, cand.serviceId as never, cand.offerRef);
      const detail = trainDetail({ offer, optionId, ...(ctx.success ? { seatCount: ctx.data.trainPick.seatCount } : {}) });
      if (detail === undefined) throw new AppError("OFFER_NOT_FOUND", "열차 정보를 읽지 못했다");
      return detail;
    }
    throw new AppError("VALIDATION", "세부를 볼 수 있는 후보가 아니다");
  }

  /**
   * 주문 옵션 시트 글 (`GET /errands/:id/order-options`, OrderDetail 보드, DR-70). 확인을 기다리는 주문 카드만: 지금 카드에 담긴 옵션이 체크돼 있고,
   * 옵션과 값은 연결이 지금 알려 준 것이다. 읽기만 한다 (돈과 상태는 건드리지 않는다).
   */
  async orderOptionDetail(userId: string, errandId: string): Promise<OptionDetail> {
    const { stored, params } = await this.editableOrder(userId, errandId);
    const getOffer = (this.connectors as Partial<Pick<ConnectorsService, "getOffer">>).getOffer;
    if (getOffer === undefined) throw new AppError("SERVICE_UNAVAILABLE", "연결 모듈에 getOffer가 아직 없다");
    const offer = await getOffer.call(this.connectors, userId, params.serviceId as never, stored.searchOfferRef ?? stored.offerRef ?? "");
    const menuLine = stored.lines[0];
    const baseAokrw = menuLine === undefined ? (offer.priceAokrw ?? 0n) * BigInt(params.qty) : BigInt(menuLine.amountAokrw);
    return orderDetail({ offer, baseAokrw, checkedIds: params.optionIds });
  }

  /** 확인을 기다리는 주문 심부름과 그 견적 입력 (옵션을 읽고 바꾸는 길이 함께 쓴다). 아니면 VALIDATION. */
  private async editableOrder(userId: string, errandId: string): Promise<{ errand: ErrandRecord; stored: StoredQuote; params: { serviceId: string; qty: number; optionIds: string[] } }> {
    const errand = await this.errands.get(userId, errandId);
    if (errand.kind !== "order") throw new AppError("VALIDATION", "주문 카드만 옵션을 바꿀 수 있다");
    if (errand.status !== "awaiting_confirm") throw new AppError("VALIDATION", "지금은 옵션을 바꿀 수 없다 (" + errand.status + ")");
    const stored = this.payableQuote(errand);
    const q = stored.quoteParams;
    const qty = q?.["qty"];
    const ids = q?.["optionIds"];
    if (q?.["kind"] !== "order" || typeof qty !== "number" || !Array.isArray(ids) || ids.some((x) => typeof x !== "string")) throw new AppError("VALIDATION", "옵션을 바꿀 수 없는 주문이다");
    return { errand, stored, params: { serviceId: errand.serviceId ?? "", qty, optionIds: ids as string[] } };
  }

  /**
   * 옵션을 바꿔 담는다 (`POST /errands/:id/order-options`, DR-70). 새 카드가 아니라 같은 카드의 값이 바뀐다: 서버가 새 옵션으로 견적을 다시 받아 심부름의 견적과 금액을 바꾸고,
   * 확인 토큰을 새로 낸다. 확인 토큰은 카드에 보인 값(금액, 견적 해시, 줄)에 묶여 있어서(cards.payloadHash) 옛 토큰으로는 바뀐 금액을 결제할 수 없다.
   * 순서: 새 견적 받기(실패하면 아무것도 안 바뀐다) -> 한 트랜잭션(심부름 행 잠금, 견적 해시 확인, 살아 있는 토큰 만료, 가장 최근 토큰이 쓰였으면 거절하고 되돌림, 견적 바꾸기) -> 새 토큰과 카드.
   * 동시에 두 번 바꾸면 늦은 쪽은 견적 해시가 달라 거절된다. 눌림과 겹치면 만료가 누르는 토큰의 행 잠금에서 기다려서, 눌림이 끝난 뒤 쓴 것으로 보인다. 돈은 나가지 않는다.
   */
  async reviseOrder(userId: string, errandId: string, optionIds: readonly string[]): Promise<{ card: ConfirmCard }> {
    if (await this.users.isServerPaused(userId)) throw new AppError("SERVICE_UNAVAILABLE", "서버 멈춤이라 카드를 바꾸지 않는다");
    const { errand, stored, params } = await this.editableOrder(userId, errandId);
    const ids = [...new Set(optionIds)];
    const getOffer = (this.connectors as Partial<Pick<ConnectorsService, "getOffer">>).getOffer;
    if (getOffer === undefined) throw new AppError("SERVICE_UNAVAILABLE", "연결 모듈에 getOffer가 아직 없다");
    const offerRef = stored.searchOfferRef ?? stored.offerRef ?? "";
    const offer = await getOffer.call(this.connectors, userId, params.serviceId as never, offerRef);
    if (!offer.available) throw new AppError("OFFER_SOLD_OUT", "자리나 재고가 없다");
    for (const id of ids) {
      const option = (offer.options ?? []).find((o) => o.id === id);
      if (option === undefined) throw new AppError("VALIDATION", "그 메뉴에 없는 옵션이다", { field: "optionIds" });
      if (!option.available) throw new AppError("OFFER_SOLD_OUT", "그 옵션은 매진이다");
    }
    const quoteParams = { kind: "order", qty: params.qty, optionIds: ids };
    const fresh = await this.connectorCalls().quote(userId, params.serviceId, offerRef, quoteParams);
    if (fresh.amountAokrw <= 0n) throw new AppError("VALIDATION", "0원은 결제할 수 없다", { field: "amountAokrw" });
    const next: StoredQuote = {
      ...stored,
      amountAokrw: fresh.amountAokrw.toString(10),
      offerRef: fresh.offerRef,
      searchOfferRef: offerRef,
      quoteHash: fresh.quoteHash,
      quoteParams,
      expiresAtMs: fresh.expiresAtMs,
      lines: fresh.lines.map((l) => ({ label: l.label, qty: l.qty, unitAokrw: l.unitAokrw.toString(10), amountAokrw: l.amountAokrw.toString(10) })),
    };
    const result = await this.errands.reviseQuote({
      errandId: errand.id,
      expectedQuoteHash: stored.quoteHash,
      quote: next,
      amountAokrw: fresh.amountAokrw,
      pressedIn: (row, tx) => this.consent.expirePayAndLatestUsed(tx, errand.id, this.cards.payloadHash(row, "pay")),
    });
    if (result === "stale") throw new AppError("VALIDATION", "카드가 그새 바뀌었다. 다시 열어 보라");
    if (result === "pressed") throw new AppError("VALIDATION", "이미 확인을 눌러서 옵션을 바꿀 수 없다");
    const card = await this.issueCard(errand.id);
    await this.events.emitAsync(EVENTS.chatReplaceCard, { userId, card } satisfies ChatReplaceCardEvent);
    return { card };
  }

  /**
   * 돈 없는 확인 (action peer): 매물 올리기, 구하기 걸기, "이대로 팔래". 토큰은 `cards.peerPayloadHash(심부름, market.peerRef)`에 묶여 있다.
   * 같은 토큰을 다시 누르면 첫 결과(done)를 다시 준다. 돈도 전화도 없다.
   */
  private async confirmPeer(errand: ErrandRecord, body: { consentToken: string; photoIds?: string[] }): Promise<ConfirmResponse> {
    const ref = await this.market.peerRef(errand.id);
    // 사진 검사는 토큰을 쓰기 전에: 0장이면 토큰이 남아 사진을 넣은 뒤 같은 카드로 다시 누를 수 있다 (DR-89)
    const photoIds = await this.market.photosToOpen(errand.id, body.photoIds);
    try {
      await this.consent.consume(body.consentToken, { userId: errand.userId, errandId: errand.id, payloadHash: this.cards.peerPayloadHash(errand, ref), action: "peer" });
    } catch (e) {
      if (e instanceof AppError && e.code === "CONSENT_USED") return { next: "done" };
      throw e;
    }
    await this.market.confirmPeer(errand.id, photoIds);
    return { next: "done" };
  }

  /** 구매 심부름이 성사 뒤 결제 카드 단계인가 (견적이 있고 중고 서비스). 구하기 초안은 견적이 없다. */
  private isMarketPay(errand: ErrandRecord): boolean {
    return errand.kind === "buy" && errand.serviceId === MARKET_SERVICE_ID && StoredQuoteSchema.safeParse(errand.quote).success;
  }

  /** 중고 심부름 만들기 (판매: sell, 구매: buy는 serviceId `market`). 초안 카드는 market.draftCard가 만들고 `issueMarketDraft`로 싣는다. */
  async createMarketErrand(userId: string, kind: "sell" | "buy"): Promise<ErrandRecord> {
    if (await this.users.isServerPaused(userId)) throw new AppError("SERVICE_UNAVAILABLE", "서버 멈춤이라 카드를 만들지 않는다");
    const created = await this.errands.create({ userId, kind, ...(kind === "buy" ? { serviceId: MARKET_SERVICE_ID } : {}) });
    await this.errands.applyEvent(created.id, { type: "planning_started", source: "server" });
    return this.mustGet(created.id);
  }

  /** market의 초안 카드(매물, 구하기)를 낸다: 심부름을 확인 기다림으로 옮기고 마지막 카드로 남긴다 (확인은 이 상태에서만 받는다). */
  async issueMarketDraft(errandId: string, card: ConfirmCard): Promise<void> {
    await this.errands.applyEvent(errandId, { type: "card_issued", source: "server" });
    await this.errands.setLastCard(errandId, card);
  }

  /** `POST /errands/:id/rate`: 얼굴 평가 (errands가 저장한다). 돈과 상태에 닿지 않는다. */
  async rate(userId: string, errandId: string, face: 1 | 2 | 3): Promise<void> {
    await this.errands.rate(userId, errandId, face);
  }

  /** 사용자의 심부름 하나를 화면 모양으로 (제안 수락을 두 번 눌렀을 때 첫 심부름을 돌려준다). */
  async viewOf(userId: string, errandId: string): Promise<{ errand: ErrandView }> {
    return { errand: this.cards.view(await this.errands.get(userId, errandId)) };
  }

  /** 먼저 제안을 수락했다: 심부름 하나를 만들어 planning에서 시작한다. 결제와 전화는 이어지는 확인 카드에서만 시작한다. */
  async startFromSuggestion(userId: string, input: { kind: ErrandKind; serviceId?: string }): Promise<{ errand: ErrandView }> {
    const created = await this.errands.create({ userId, kind: input.kind, ...(input.serviceId === undefined ? {} : { serviceId: input.serviceId }), source: "user" });
    await this.errands.applyEvent(created.id, { type: "planning_started", source: "user" });
    return { errand: this.cards.view(await this.mustGet(created.id)) };
  }
  /**
   * `POST /errands/:id/decline`: 돈이 나가기 전 심부름을 그만둔다. 서명 창이 열려 있을 수 있는 심부름은 그만둘 수 없다:
   * 그만뒀는데 사용자가 승인하면 돈이 나가기 때문이다 (파우치에는 요청을 거두는 호출이 없다). 체인에 결제가 이미 있어도 그만둘 수 없다 (판정이 먼저).
   */
  async decline(userId: string, errandId: string): Promise<{ errand: ErrandView }> {
    const errand = await this.errands.get(userId, errandId);
    // 미뤄 건 전화(시간대 밖이라 정한 시각에 걸기로 한 것)는 calls가 거절한다: 돈이 없고, 그 시각의 작업은 상태를 보고 아무것도 안 한다
    if ((errand.kind === "call_shop" || errand.kind === "call_refund") && errand.status === "waiting_external" && errand.substep === "call_scheduled") {
      await this.calls.cancelScheduled(userId, errandId);
      return { errand: this.cards.view(await this.mustGet(errandId)) };
    }
    if (!(DECLINABLE as readonly string[]).includes(errand.status)) throw new AppError("VALIDATION", "지금은 그만둘 수 없다 (" + errand.status + ")");
    await this.assertNothingInFlight(errand);
    if (errand.kind === "sell" || errand.kind === "buy") {
      // 성사 제안에 "안 팔래", "안 살래": 거래를 접고 양쪽을 다시 연다 (market이 이 심부름도 다시 연다). 거래가 없으면 그냥 그만둔다 (초안 그만두기)
      await this.market.decline(errandId);
      const after = await this.mustGet(errandId);
      if (after.status !== errand.status || after.substep !== errand.substep) return { errand: this.cards.view(after) };
    }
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
    // 취소 시트가 약속한 것(환불 있음, 환불 없음)이 지금도 맞아야 한다: 시트를 낸 뒤 환불 기한이 지났으면 해시가 달라져 옛 토큰은 거절된다 (그냥 환불 없이 취소하지 않는다)
    const noRefund = await this.pastRefundDeadline(errand);
    await this.consent.consume(body.consentToken, { userId, errandId, payloadHash: this.cards.payloadHash(errand, "cancel", noRefund ? "no-refund" : undefined), action: "cancel" });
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
    // 이미 막힌 심부름(막힘 카드를 다시 보여 줄 때)은 상태를 또 옮기지 않는다 (이동표에 blocked -> blocked는 없다)
    if (errand.status !== "blocked") {
      await this.toRunning(errand);
      await this.errands.applyEvent(errand.id, { type: "blocked", source: "server", code });
    }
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
    let reheld = false;
    if (errand.kind === "reservation") {
      // 새 카드에는 새 보류가 따른다 (옛 보류는 놓였거나 가격이 달라졌다). 자리가 없으면 카드 대신 막힘
      try {
        reheld = (await this.holdSeat(errand, fresh === null ? stored : { ...stored, amountAokrw: fresh.amountAokrw.toString(), offerRef: fresh.offerRef, quoteHash: fresh.quoteHash, expiresAtMs: fresh.expiresAtMs, lines: fresh.lines.map((l) => ({ label: l.label, qty: l.qty, unitAokrw: l.unitAokrw.toString(), amountAokrw: l.amountAokrw.toString() })) })).reheld;
      } catch (e) {
        return this.quoteFailed(errand, stored, e);
      }
    }
    const card = await this.issueCard(errand.id);
    if (why === "price") await this.publish(errand.userId, { type: "say", messageId: uuidv7(), text: PRICE_CHANGED_TEXT, errandId: errand.id });
    else if (reheld) await this.publish(errand.userId, { type: "say", messageId: uuidv7(), text: RESERVATION_RECHECK_TEXT, errandId: errand.id });
    await this.publish(errand.userId, { type: "confirm_card", card });
    return { next: "new_card", card };
  }

  /** 카드를 새로 내고 상태를 awaiting_confirm으로 (이전 카드의 토큰은 새 토큰이 대신한다). */
  private async issueCard(errandId: string): Promise<ConfirmCard> {
    await this.errands.applyEvent(errandId, { type: "card_issued", source: "server" });
    const current = await this.mustGet(errandId);
    // 구독 시작 카드는 결제가 아니라 한도 서명이다 (action limit)
    const isStart = StoredQuoteSchema.safeParse(current.quote).data?.subscriptionPlan !== undefined;
    const card = await this.cards.confirm(current, isStart ? "limit" : "pay");
    await this.errands.setLastCard(errandId, card);
    return card;
  }

  /** 새 카드를 만들어 대화로 보낸다 (사용자 요청 없이 생긴 새 카드: 한도 올린 뒤, 지갑 채운 뒤). 서버 멈춤이면 카드를 만들지 않는다. 낸 카드가 있으면 true. */
  private async reissue(errandId: string, say?: string): Promise<boolean> {
    const errand = await this.mustGet(errandId);
    if (await this.users.isServerPaused(errand.userId)) return false;
    // 예약은 새 카드와 함께 자리를 다시 잡는다 (보류가 끝났을 수 있다). 자리가 없으면 새 카드를 내지 않는다
    let reheld = false;
    if (errand.kind === "reservation") {
      try {
        reheld = (await this.holdSeat(errand, this.payableQuote(errand))).reheld;
      } catch (e) {
        this.alert("새 카드 전에 자리를 다시 잡지 못했다 (심부름 " + errandId + "): " + codeOf(e));
        return false;
      }
    }
    const card = await this.issueCard(errandId);
    if (reheld && say === undefined) await this.publish(errand.userId, { type: "say", messageId: uuidv7(), text: RESERVATION_RECHECK_TEXT, errandId });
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
    if (!PAY_CONFIRM_KINDS.includes(errand.kind) || (errand.kind === "buy" && errand.serviceId !== MARKET_SERVICE_ID)) throw new AppError("SERVICE_UNAVAILABLE", "이 종류의 확인은 이 길로 처리하지 않는다: " + errand.kind);
    const parsed = StoredQuoteSchema.safeParse(errand.quote);
    if (!parsed.success || errand.serviceId === null) throw new AppError("INTERNAL", "심부름에 견적이나 서비스가 없다");
    // 중고는 연결의 offerRef가 없다 (견적은 market의 MarketTerms)
    if (parsed.data.offerRef === undefined && errand.serviceId !== MARKET_SERVICE_ID) throw new AppError("INTERNAL", "견적에 offerRef가 없다: 연결의 견적 값을 그대로 옮겨 적어야 견적을 다시 확인할 수 있다");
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
