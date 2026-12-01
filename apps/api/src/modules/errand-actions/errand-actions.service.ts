import type { OnModuleInit } from "@nestjs/common";
import { Inject, Injectable, Logger } from "@nestjs/common";
import { EventEmitter2, OnEvent } from "@nestjs/event-emitter";
import type { Address, AppErrorCode, ChatEvent, ConfirmCard, ConfirmResponse, ErrandKind, ErrandView, SignStep } from "@yongi/shared";
import { AppError, errandRefToBytes32 } from "@yongi/shared";
import type { Hex } from "viem";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { EVENTS } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import type { ChatPublishEvent, PermsChangedEvent, WalletFundedEvent } from "../../common/events";
import { CallsService } from "../calls/calls.service";
import { CardsService } from "../cards/cards.service";
import { StoredQuoteSchema } from "../cards/errand-record";
import type { ErrandRecord, StoredQuote } from "../cards/errand-record";
import { SHOP_REJECTED_TEXT } from "../cards/live-card";
import { ConnectorsService } from "../connectors/connectors.service";
import { ConsentService } from "../consent/consent.service";
import { ErrandsService } from "../errands/errands.service";
import { JobsService } from "../jobs/jobs.service";
import { MarketService } from "../market/market.service";
import { NotificationsService } from "../notifications/notifications.service";
import { PaymentService } from "../payment/payment.service";
import type { Judgement, PayInput } from "../payment/payment.service";
import { UsersService } from "../users/users.service";
import type { ConnectorCalls, PortQuote, PortStatus } from "./connector-port";

/** 돈이 나가는 심부름 종류 (확인 카드 하나가 결제 하나). 중고 구매(buy)는 market이 맡는다. */
const PAYMENT_KINDS: readonly ErrandKind[] = ["order", "reservation", "subscription_charge", "train"];
/** 사용자가 카드에서 그만둘 수 있는 상태 (이동표 `declined`). */
const DECLINABLE = ["draft", "needs_info", "planning", "awaiting_confirm", "blocked", "failed"] as const;

export const JOB_CHAIN_LOG = "errand.chain_log";
export const JOB_STATUS_POLL = "errand.status_poll";
export const JOB_REFUND_WATCH = "errand.refund_watch";
/** 환불 확인을 이 간격으로 다시 본다. 인덱서가 로그를 읽으면 같은 판정이 한 번 더 일어나므로 이 횟수 뒤에는 인덱서에 맡긴다. */
const REFUND_WATCH_EVERY_MS = 10_000;
const REFUND_WATCH_MAX = 30;

type ChainLogPayload = { errandId: string; kind: "paid" | "refunded" };
type StatusPollPayload = { errandId: string };
type RefundWatchPayload = { errandId: string; attempt: number; reason: "user" | "shop_rejected" | "place_failed" };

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
    this.jobs.register<ChainLogPayload>(JOB_CHAIN_LOG, async (p) => void (await this.onChainLog(p.errandId, p.kind)));
    this.jobs.register<StatusPollPayload>(JOB_STATUS_POLL, async (p) => void (await this.pollStatus(p.errandId)));
    this.jobs.register<RefundWatchPayload>(JOB_REFUND_WATCH, async (p) => void (await this.watchRefund(p.errandId, p.attempt, p.reason)));
  }

  // ---------------------------------------------------------------- 초안

  /** 심부름 만들기 + 확인 카드 (agent, 구독, 제안이 부른다). 카드는 호출한 쪽이 대화에 싣는다. */
  async draft(input: DraftInput): Promise<{ errand: ErrandRecord; card: ConfirmCard }> {
    if (!PAYMENT_KINDS.includes(input.kind)) throw new AppError("VALIDATION", "이 종류의 초안은 아직 이 길이 없다: " + input.kind);
    if (await this.users.isServerPaused(input.userId)) throw new AppError("SERVICE_UNAVAILABLE", "서버 멈춤이라 카드를 만들지 않는다");
    const created = await this.errands.create({
      userId: input.userId,
      kind: input.kind,
      serviceId: input.serviceId,
      amountAokrw: BigInt(input.quote.amountAokrw),
      quote: input.quote,
      ...(input.parentId === undefined ? {} : { parentId: input.parentId }),
    });
    await this.errands.applyEvent(created.id, { type: "planning_started", source: "server" });
    const card = await this.issueCard(created.id);
    return { errand: await this.mustGet(created.id), card };
  }

  // ---------------------------------------------------------------- 확인 (결제의 유일한 입구)

  /**
   * `POST /errands/:id/confirm`. 순서: 확인 토큰 -> 견적 다시 확인 -> 잔액, dry run (한 번에 서명 지시 전) -> 서명 지시.
   * 같은 토큰으로 다시 누르면 첫 결과(서명 지시)를 다시 준다. 한도 0인 서비스는 `grant`, 막히면 막힘 카드를 함께 준다.
   */
  async confirm(userId: string, errandId: string, body: { consentToken: string }): Promise<ConfirmResponse> {
    const errand = await this.errands.get(userId, errandId);
    const quote = this.payableQuote(errand);
    if (await this.users.isServerPaused(userId)) throw new AppError("SERVICE_UNAVAILABLE", "서버 멈춤이라 결제를 시작하지 않는다");
    if (errand.status !== "awaiting_confirm" && errand.status !== "running" && errand.status !== "failed") throw new AppError("CONSENT_INVALID", "지금은 확인할 수 없는 상태다");

    try {
      await this.consent.consume(body.consentToken, { userId, errandId, payloadHash: this.cards.payloadHash(errand, "pay"), action: "pay" });
    } catch (e) {
      if (e instanceof AppError && e.code === "CONSENT_USED") return this.replayConfirm(errand, quote);
      if (e instanceof AppError && e.code === "CONSENT_EXPIRED" && errand.status === "awaiting_confirm") return this.freshCard(errand, quote, null);
      throw e;
    }
    // 토큰이 이번에 쓰였다. 상태가 awaiting_confirm이 아니면 쓰이지 않은 토큰이 아직 살아 있던 이상한 경우다.
    if (errand.status !== "awaiting_confirm") throw new AppError("CONSENT_INVALID", "지금은 확인할 수 없는 상태다");

    try {
      return await this.confirmPay(errand, quote);
    } catch (e) {
      if (e instanceof AppError && e.code.startsWith("POUCHI_")) throw e;
      // 토큰은 이미 쓰였다. 서버 쪽 일시 실패면 새 카드를 내서 사람이 다시 누를 수 있게 한다 (자동 재시도는 없다).
      this.logger.error("confirm 도중 실패 (심부름 " + errand.id + "): " + (e instanceof Error ? e.message : String(e)));
      const current = await this.mustGet(errand.id);
      if (current.status === "awaiting_confirm") await this.issueCard(current.id).catch(() => undefined);
      throw e;
    }
  }

  private async confirmPay(errand: ErrandRecord, stored: StoredQuote): Promise<ConfirmResponse> {
    const calls = this.connectorCalls();
    const serviceId = errand.serviceId ?? "";
    // 2. 견적 다시 확인
    let fresh: PortQuote;
    try {
      fresh = await calls.quote({ userId: errand.userId, serviceId, offerRef: stored.offerRef ?? "", params: stored.quoteParams ?? {} });
    } catch (e) {
      return this.blocked(errand, codeOf(e));
    }
    if (fresh.amountAokrw !== BigInt(stored.amountAokrw) || fresh.quoteHash.toLowerCase() !== stored.quoteHash.toLowerCase()) {
      return this.freshCard(errand, stored, fresh);
    }
    // 3, 4. 잔액, dry run
    const wallet = await this.users.walletOf(errand.userId);
    const pay = this.payInput(errand, stored, wallet);
    const pre = await this.payment.preflight(pay);
    if (!pre.ok) {
      if (pre.needsGrant === true) return { next: "grant", serviceId };
      return this.blocked(errand, pre.code, pre.blockedContext);
    }
    // 서명 지시: 토큰은 이미 쓰였다. 심부름은 running.signing
    await this.errands.applyEvent(errand.id, { type: "consent_used", source: "user", substep: "signing" });
    return { next: "sign", step: await this.signStep(errand, stored, pay) };
  }

  /** 같은 토큰으로 다시 누름: 첫 결과를 준다. */
  private async replayConfirm(errand: ErrandRecord, stored: StoredQuote): Promise<ConfirmResponse> {
    if (errand.status === "awaiting_confirm") return this.freshCard(errand, stored, null);
    if (errand.status !== "running" && errand.status !== "failed") return { next: "done" };
    if (errand.status === "failed") await this.errands.applyEvent(errand.id, { type: "consent_used", source: "user", substep: "signing" });
    const wallet = await this.users.walletOf(errand.userId);
    return { next: "sign", step: await this.signStep(errand, stored, this.payInput(errand, stored, wallet)) };
  }

  /** 서명 요청을 만들고(같은 errandRef는 같은 요청) 요청 id를 심부름에 남기고, 진행 카드를 대화에 싣는다. 서명 요청을 못 만들면 실패 사건. */
  private async signStep(errand: ErrandRecord, stored: StoredQuote, pay: PayInput): Promise<SignStep> {
    let step: SignStep;
    try {
      step = await this.payment.buildPaySign({ ...pay, title: stored.what ?? stored.title, payeeLabel: stored.payeeLabel ?? stored.serviceName, what: stored.what ?? stored.title });
    } catch (e) {
      // 서명 요청을 못 만들었다: 지갑 창은 열리지 않는다. 실패로 두고(자동 재시도 없음) 같은 카드를 사람이 다시 누르게 한다
      await this.errands.applyEvent(errand.id, { type: "failed", source: "server", code: codeOf(e) });
      throw e;
    }
    if (step.sign.mode === "request") await this.errands.setSignRequest(errand.id, step.sign.requestId);
    await this.publish(errand.userId, { type: "live_card", live: this.cards.live(await this.mustGet(errand.id), "paying") });
    return step;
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
        ...this.payInput(errand, stored, wallet),
        ...(errand.signRequestId == null ? {} : { requestId: errand.signRequestId }),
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
    let placement;
    try {
      placement = await this.connectorCalls().place({
        userId: errand.userId,
        serviceId: errand.serviceId ?? "",
        errandRef: errand.id,
        quote: this.portQuote(stored),
        paid: { errandRef: errand.id, txHash: judged.txHash, logIndex: judged.logIndex, payer: wallet, amountAokrw: BigInt(stored.amountAokrw), quoteHash: stored.quoteHash as Hex, paidAtMs: judged.paidAtMs },
      });
    } catch (e) {
      this.logger.error("운영 알림: 결제 뒤 접수에 실패해 환불로 간다 (심부름 " + errand.id + "): " + codeOf(e));
      await this.startRefund(await this.mustGet(errand.id), "place_failed");
      return;
    }
    await this.errands.applyEvent(errand.id, { type: "progressed", source: "server", substep: placement.substep ?? "placed", payload: { externalRef: placement.externalRef } });
    await this.afterStatus(await this.mustGet(errand.id), placement);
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
    await this.publish(errand.userId, { type: "live_card", live: this.cards.live(errand, "waiting") });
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
    const status = await this.connectorCalls().status({ userId: errand.userId, serviceId: errand.serviceId ?? "", errandRef: errand.id });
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
   * 남이 같은 errandRef로 다른 금액을 냈을 수 있어서 카드 값과 맞는지 payment.judge가 본다.
   */
  async onChainLog(errandId: string, kind: "paid" | "refunded"): Promise<void> {
    const errand = await this.errands.find(errandId);
    if (errand === null) {
      this.logger.warn("체인 로그에 해당하는 심부름이 없다 (" + errandId + ")");
      return;
    }
    if (kind === "refunded") {
      await this.watchRefund(errandId, REFUND_WATCH_MAX, "user");
      return;
    }
    if (errand.status !== "running" && errand.status !== "failed") return;
    const stored = this.payableQuote(errand);
    const wallet = await this.users.walletOf(errand.userId);
    const judged = await this.payment.judge(this.payInput(errand, stored, wallet));
    await this.applyJudgement(errand, stored, wallet, judged, false);
  }

  // ---------------------------------------------------------------- 환불

  /**
   * 환불 길 (stop-and-refund.md): 연결에 취소를 알리고(목 연결이 서비스 정산 키로 환불한다, 서버 지갑이 아니다) 환불 확인을 기다린다.
   * 환불 판정은 `ErrandRefunded` 로그다. 환불할 수 없으면 운영 알림만 남기고 `cancel_requested`에 둔다 (돈이 나갔으니 사람이 본다).
   */
  private async startRefund(errand: ErrandRecord, reason: RefundWatchPayload["reason"]): Promise<void> {
    await this.errands.applyEvent(errand.id, { type: "cancel_requested", source: "server", payload: { refundable: true, reason } });
    try {
      const result = await this.connectorCalls().cancel({ userId: errand.userId, serviceId: errand.serviceId ?? "", errandRef: errand.id });
      if (!result.cancelled || !result.refundable) this.logger.error("운영 알림: 환불해야 하는 결제인데 연결이 환불을 받지 않는다 (심부름 " + errand.id + ")");
    } catch (e) {
      this.logger.error("운영 알림: 환불 요청에 실패했다 (심부름 " + errand.id + "): " + codeOf(e));
    }
    await this.jobs.enqueue(JOB_REFUND_WATCH, errand.id + ":0", { errandId: errand.id, attempt: 0, reason } satisfies RefundWatchPayload, new Date(this.clock.nowMs() + REFUND_WATCH_EVERY_MS));
  }

  /** 환불 확인: 영수증 판정이 확정이면 `refunded` 사건, 환불 영수증, 말. 아직이면 같은 일을 잠시 뒤 다시 본다 (읽기만, 돈을 보내지 않는다). */
  async watchRefund(errandId: string, attempt: number, reason: RefundWatchPayload["reason"]): Promise<void> {
    const errand = await this.errands.find(errandId);
    if (errand === null || errand.status !== "waiting_external" || errand.substep !== "cancel_requested") return;
    const stored = this.payableQuote(errand);
    const wallet = await this.users.walletOf(errand.userId);
    const judged = await this.payment.judgeRefund(errandRefToBytes32(errand.id), wallet);
    if (judged.outcome !== "confirmed") {
      if (attempt < REFUND_WATCH_MAX) {
        await this.jobs.enqueue(JOB_REFUND_WATCH, errand.id + ":" + (attempt + 1), { errandId: errand.id, attempt: attempt + 1, reason } satisfies RefundWatchPayload, new Date(this.clock.nowMs() + REFUND_WATCH_EVERY_MS));
      }
      return;
    }
    const applied = await this.errands.applyEvent(errand.id, { type: "refunded", source: "chain", txHash: judged.txHash, logIndex: judged.logIndex, payload: { atMs: judged.atMs } });
    if (!applied.applied) return;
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
        proofs: [],
      }),
    );
    await this.publish(errand.userId, { type: "result", errandId: errand.id, text: reason === "shop_rejected" ? SHOP_REJECTED_TEXT : this.cards.refundedSay(errand), receipt: true });
  }

  // ---------------------------------------------------------------- 그만두기, 취소

  /** `POST /errands/:id/decline`: 돈이 나가기 전 심부름을 그만둔다. */
  async decline(userId: string, errandId: string): Promise<{ errand: ErrandView }> {
    const errand = await this.errands.get(userId, errandId);
    if (!(DECLINABLE as readonly string[]).includes(errand.status)) throw new AppError("VALIDATION", "지금은 그만둘 수 없다 (" + errand.status + ")");
    await this.errands.applyEvent(errandId, { type: "declined", source: "user" });
    return { errand: this.cards.view(await this.mustGet(errandId)) };
  }

  /** `POST /errands/:id/cancel/prepare`: 취소 시트의 확인 카드와 취소용 토큰. 결제된 뒤 환불을 기다리기 전에만. */
  async cancelPrepare(userId: string, errandId: string): Promise<{ card: ConfirmCard }> {
    const detail = await this.errands.getDetail(userId, errandId);
    if (!detail.cancellable) throw new AppError("VALIDATION", "지금은 취소할 수 없다");
    return { card: await this.cards.confirm(detail.errand, "cancel") };
  }

  /** `POST /errands/:id/cancel`: 취소 토큰 검사 -> 연결에 취소 -> 환불을 기다린다 (환불할 것이 없으면 바로 취소됨). */
  async cancel(userId: string, errandId: string, body: { consentToken: string }): Promise<{ errand: ErrandView }> {
    const detail = await this.errands.getDetail(userId, errandId);
    if (!detail.cancellable) throw new AppError("VALIDATION", "지금은 취소할 수 없다");
    const errand = detail.errand;
    await this.consent.consume(body.consentToken, { userId, errandId, payloadHash: this.cards.payloadHash(errand, "cancel"), action: "cancel" });
    const result = await this.connectorCalls().cancel({ userId, serviceId: errand.serviceId ?? "", errandRef: errand.id });
    if (!result.cancelled) throw new AppError("VALIDATION", result.reason === "too_late" ? "취소할 수 있는 시간이 지났다" : "이미 끝난 심부름이라 취소할 수 없다");
    await this.errands.applyEvent(errandId, { type: "cancel_requested", source: "user", payload: { refundable: result.refundable, reason: "user" } });
    if (result.refundable) {
      await this.jobs.enqueue(JOB_REFUND_WATCH, errandId + ":0", { errandId, attempt: 0, reason: "user" } satisfies RefundWatchPayload, new Date(this.clock.nowMs() + REFUND_WATCH_EVERY_MS));
    }
    return { errand: this.cards.view(await this.mustGet(errandId)) };
  }

  /** `POST /errands/:id/resume`: 막힌 심부름의 새 확인 카드 (한도를 고치거나 지갑을 채우고 돌아왔을 때). */
  async resume(userId: string, errandId: string): Promise<{ next: "new_card"; card: ConfirmCard }> {
    const errand = await this.errands.get(userId, errandId);
    if (errand.status !== "blocked") throw new AppError("VALIDATION", "막힌 심부름이 아니다");
    return { next: "new_card", card: await this.issueCard(errandId) };
  }

  // ---------------------------------------------------------------- 받는 사건

  /** 한도를 올리거나 서비스를 켠 뒤: 그 서비스에서 기다리던 심부름마다 새 확인 카드를 보낸다. */
  @OnEvent(EVENTS.permsChanged)
  async onPermsChanged(event: PermsChangedEvent): Promise<void> {
    if (event.serviceId === undefined) return;
    for (const errand of await this.errands.listWaitingOnService(event.userId, event.serviceId)) {
      if (!PAYMENT_KINDS.includes(errand.kind)) continue;
      await this.reissue(errand.id);
    }
  }

  /** 지갑을 채운 뒤: 잔액 부족으로 막힌 심부름 중 이제 낼 수 있는 것에 새 확인 카드 (한 번만: 이미 카드가 있으면 상태가 달라 건너뛴다). */
  @OnEvent(EVENTS.walletFunded)
  async onWalletFunded(event: WalletFundedEvent): Promise<void> {
    for (const errand of await this.errands.listBlocked(event.userId, "CHAIN_INSUFFICIENT_FUNDS")) {
      if (errand.amountAokrw === null || errand.amountAokrw > event.balance) continue;
      await this.reissue(errand.id, "채웠어용! 이어서 다녀올까용?");
    }
  }

  // ---------------------------------------------------------------- 도우미

  private async blocked(errand: ErrandRecord, code: AppErrorCode, context: Parameters<CardsService["blocked"]>[2] = {}): Promise<ConfirmResponse> {
    await this.errands.applyEvent(errand.id, { type: "blocked", source: "server", code });
    const card = await this.cards.blocked(await this.mustGet(errand.id), code, context);
    return { next: "blocked", code, ...(errand.serviceId === null ? {} : { serviceId: errand.serviceId }), card };
  }

  /** 새 확인 카드 (만료, 가격 바뀜). 새 견적이 있으면 심부름의 견적을 먼저 바꾼다. */
  private async freshCard(errand: ErrandRecord, stored: StoredQuote, fresh: PortQuote | null): Promise<ConfirmResponse> {
    if (fresh !== null) {
      const next: StoredQuote = {
        ...stored,
        amountAokrw: fresh.amountAokrw.toString(),
        quoteHash: fresh.quoteHash,
        expiresAtMs: fresh.expiresAtMs,
        lines: fresh.lines.map((l) => ({ label: l.label, qty: l.qty, unitAokrw: l.unitAokrw.toString(), amountAokrw: l.amountAokrw.toString() })),
      };
      await this.errands.replaceQuote(errand.id, next, fresh.amountAokrw);
    }
    return { next: "new_card", card: await this.issueCard(errand.id) };
  }

  /** 카드를 새로 내고 상태를 awaiting_confirm으로 (이전 카드의 토큰은 새 토큰이 대신한다). */
  private async issueCard(errandId: string): Promise<ConfirmCard> {
    await this.errands.applyEvent(errandId, { type: "card_issued", source: "server" });
    return this.cards.confirm(await this.mustGet(errandId), "pay");
  }

  /** 새 카드를 만들어 대화로 보낸다 (사용자 요청 없이 생긴 새 카드: 한도 올린 뒤, 지갑 채운 뒤). */
  private async reissue(errandId: string, say?: string): Promise<void> {
    const errand = await this.mustGet(errandId);
    const card = await this.issueCard(errandId);
    if (say !== undefined) await this.publish(errand.userId, { type: "say", messageId: uuidv7(), text: say, errandId });
    await this.publish(errand.userId, { type: "confirm_card", card });
  }

  private async publish(userId: string, event: ChatEvent): Promise<void> {
    await this.events.emitAsync(EVENTS.chatPublish, { userId, event } satisfies ChatPublishEvent);
  }

  private payInput(errand: ErrandRecord, stored: StoredQuote, wallet: Address): PayInput {
    return { wallet, errandRef: errandRefToBytes32(errand.id), serviceId: errand.serviceId ?? "", amountAokrw: BigInt(stored.amountAokrw), quoteHash: stored.quoteHash as Hex };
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
    return { quote: c.quote.bind(c), place: c.place.bind(c), status: c.status.bind(c), cancel: c.cancel.bind(c) };
  }

  private async mustGet(errandId: string): Promise<ErrandRecord> {
    const errand = await this.errands.find(errandId);
    if (errand === null) throw new AppError("NOT_FOUND", "심부름이 없다");
    return errand;
  }
}

function codeOf(e: unknown): AppErrorCode {
  return e instanceof AppError ? e.code : "INTERNAL";
}
