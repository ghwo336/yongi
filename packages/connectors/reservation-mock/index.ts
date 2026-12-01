// reservation-mock: 식당 예약 목 (SERVICE.md). 상태와 스위치는 ctx.mock으로만.
import { z } from "zod";
import { formatWon, kstDateToMs, kstParts, onchainServiceId } from "@yongi/shared";
import type { MockServiceId } from "@yongi/shared";
import { ConnectorError } from "../core/errors";
import {
  applyLimit, asConnectorError, bumpedUnit, ext, guard, hashHex, includesText, loadState, loadSwitches, peekSwitches, requireMock, roll,
} from "../core/helpers";
import { formatKstHm, formatKstYmd, parseKstDate, parseKstTime } from "../core/kst";
import { assertPaidMatchesQuote, buildQuote, computeQuoteHash, makeLine } from "../core/quote-hash";
import type {
  CancelPolicy, CancelResult, Candidate, ConnectorCtx, ExternalStatus, Hold, Offer, PayableConnector, Placement, Quote,
  QuoteParams, SearchableConnector, SearchInput,
} from "../core/types";
import { PLACES, findPlace } from "./places";
import type { Place } from "./places";

const ID = "reservation-mock" satisfies MockServiceId;
export const RESERVATION_QUOTE_TTL_MS = 10 * 60 * 1000;
/** 자리 보류 시간 (services/reservation-mock.md: 10분). */
export const RESERVATION_HOLD_MS = 10 * 60 * 1000;
/** 방문 몇 시간 전까지 취소하면 보증금을 돌려주나. 위키가 정하지 않은 목 기본값 (24시간). */
export const RESERVATION_REFUND_BEFORE_START_MS = 24 * 60 * 60 * 1000;
/** confirmDelaySec 스위치가 없을 때 가게 확인 지연 (위키가 정하지 않은 목 기본값). */
export const RESERVATION_DEFAULT_CONFIRM_DELAY_SEC = 30;
export const RESERVATION_MAX_PARTY = 20;

const ReservationParamsSchema = z.object({
  kind: z.literal("reservation"),
  startAtMs: z.number().int().positive(),
  partySize: z.number().int().min(1).max(RESERVATION_MAX_PARTY),
});

const ReservationStateSchema = z.object({
  phase: z.enum(["held", "released", "placed", "cancelled"]),
  quoteHash: z.string(),
  startAtMs: z.number().int(),
  /** 10진 정수 문자열 (JSON에 bigint를 담을 수 없다). */
  amountAokrw: z.string().regex(/^(0|[1-9][0-9]*)$/),
  holdRef: z.string(),
  holdExpiresAtMs: z.number().int(),
  placedAtMs: z.number().int().optional(),
  confirmDelayMs: z.number().int().nonnegative().optional(),
  rejected: z.boolean().optional(),
  externalRef: z.string().optional(),
  cancelRefundable: z.boolean().optional(),
});
type ReservationState = z.infer<typeof ReservationStateSchema>;

/** 견적이 묶은 선택: `r:<placeId>:<startAtMs>:<partySize>`. 해시가 offerRef를 덮으므로 선택이 해시에 묶인다. */
const QUOTE_REF_RE = /^r:([^:]+):(\d+):(\d+)$/;
function quoteRef(placeId: string, startAtMs: number, partySize: number): string {
  return "r:" + placeId + ":" + String(startAtMs) + ":" + String(partySize);
}
function parseQuoteRef(ref: string): { place: Place; startAtMs: number; partySize: number } {
  const m = QUOTE_REF_RE.exec(ref);
  const place = m ? findPlace(m[1] ?? "") : undefined;
  if (!m || !place) throw new ConnectorError("NOT_FOUND", "예약 견적의 offerRef가 아니다");
  return { place, startAtMs: Number(m[2]), partySize: Number(m[3]) };
}

/** 검색이 주는 offerRef: `<placeId>` 또는 `<placeId>@YYYY-MM-DD`. */
function splitOfferRef(ref: string): { place: Place; date?: string } {
  const [id, date] = ref.split("@");
  const place = findPlace(id ?? "");
  if (!place) throw new ConnectorError("NOT_FOUND", "없는 예약처");
  return date === undefined ? { place } : { place, date };
}

function slotTimeMs(startAtMs: number): { hm: string; dayStartMs: number } {
  const p = kstParts(startAtMs);
  return { hm: formatKstHm(startAtMs), dayStartMs: kstDateToMs(p.year, p.month, p.day) };
}

function cancelPolicyFor(place: Place, startAtMs: number): CancelPolicy {
  const text =
    place.depositAokrw === 0n
      ? "보증금이 없어요"
      : "방문 24시간 전까지 취소하면 보증금을 돌려받고, 그 뒤 취소는 환불이 없어요";
  return {
    cancellableUntilMs: null,
    refundableUntilMs: startAtMs - RESERVATION_REFUND_BEFORE_START_MS,
    text: ext(ID, text),
  };
}

function soldOutByRate(rate: number, placeId: string, startAtMs: number | undefined): boolean {
  return roll("soldout:" + ID + ":" + placeId + ":" + String(startAtMs ?? 0)) < rate;
}

function candidateOf(place: Place, args: { date?: string; time?: string; soldOutRate: number }): Candidate {
  const dateMs = parseKstDate(args.date);
  const timeMs = parseKstTime(args.time);
  const requested = dateMs !== undefined && timeMs !== undefined ? dateMs + timeMs : undefined;
  const hasSlot = args.time === undefined || place.slots.includes(args.time);
  const available = hasSlot && !soldOutByRate(args.soldOutRate, place.id, requested);
  const subText = hasSlot ? "자리 있음" : "가능한 시간 " + place.slots.join(", ");
  const c: Candidate = {
    serviceId: ID,
    offerRef: args.date ? place.id + "@" + args.date : place.id,
    title: ext(ID, place.name),
    sub: ext(ID, subText),
    priceAokrw: place.depositAokrw,
    available,
    confirmBy: place.confirmBy,
    placeRef: place.id,
    fields: {
      placeName: ext(ID, place.name),
      area: ext(ID, place.areas.join(", ")),
      slots: ext(ID, place.slots.join(", ")),
      depositAmount: ext(ID, place.depositAokrw === 0n ? "없음" : formatWon(place.depositAokrw)),
      cancelPolicy: ext(ID, place.depositAokrw === 0n ? "보증금이 없어요" : "방문 24시간 전까지 취소하면 보증금 환불, 그 뒤 취소는 환불 없음"),
    },
  };
  if (requested !== undefined) c.startAtMs = requested;
  return c;
}

function progress(state: ReservationState, nowMs: number): ExternalStatus {
  if (state.phase === "cancelled" || state.phase === "released") return {};
  if (state.phase === "held" || state.placedAtMs === undefined) {
    return { substep: "held", nextStepAtMs: state.holdExpiresAtMs };
  }
  const delay = state.confirmDelayMs ?? 0;
  const t = nowMs - state.placedAtMs;
  if (t < delay) return { substep: "held", nextStepAtMs: state.placedAtMs + delay };
  if (state.rejected) return { outcome: "rejected" };
  if (t < 2 * delay) return { substep: "confirmed_by_shop", nextStepAtMs: state.placedAtMs + 2 * delay };
  if (nowMs < state.startAtMs) return { substep: "upcoming", nextStepAtMs: state.startAtMs };
  // 방문 확인은 1차에 하지 않는다: 목은 방문 시각이 지나면 자동 완료 (reservation.md 흐름 7)
  return { substep: "visited", outcome: "done" };
}

export const reservationMock: SearchableConnector & PayableConnector = {
  id: ID,
  kinds: ["reservation"],
  capabilities: ["searchable", "payable"],
  onchainServiceId: onchainServiceId(ID),

  async search(input: SearchInput, ctx: ConnectorCtx): Promise<Candidate[]> {
    guard(ctx);
    const sw = await loadSwitches(ctx, ID);
    if (input.kind !== "reservation") return [];
    const { area, date, time } = input.constraints;
    const query = input.query?.trim();
    const found = PLACES.filter((p) => {
      if (area && !p.areas.some((a) => includesText(a, area) || includesText(area, a))) return false;
      if (query && !includesText(p.name, query)) return false;
      return true;
    }).map((p) => candidateOf(p, { ...(date ? { date } : {}), ...(time ? { time } : {}), soldOutRate: sw.soldOutRate }));
    return applyLimit(found, input.limit);
  },

  async getOffer(offerRef: string, ctx: ConnectorCtx): Promise<Offer> {
    guard(ctx);
    const sw = await loadSwitches(ctx, ID);
    const { place, date } = splitOfferRef(offerRef);
    const dateMs = parseKstDate(date);
    const base = candidateOf(place, { ...(date ? { date } : {}), soldOutRate: sw.soldOutRate });
    const options = place.slots.map((hm) => {
      const startAtMs = dateMs === undefined ? undefined : dateMs + (parseKstTime(hm) ?? 0);
      const o: NonNullable<Offer["options"]>[number] = {
        id: hm,
        label: ext(ID, hm),
        available: !soldOutByRate(sw.soldOutRate, place.id, startAtMs),
      };
      if (startAtMs !== undefined) o.startAtMs = startAtMs;
      return o;
    });
    const offer: Offer = { ...base, options };
    // 취소 정책은 시간마다 다르다(방문 시각 기준). 시간이 하나뿐인 장소만 여기에 싣고, 아니면 견적(quote)이 시간별로 준다
    if (dateMs !== undefined && place.slots.length === 1 && place.slots[0] !== undefined) {
      offer.cancelPolicy = cancelPolicyFor(place, dateMs + (parseKstTime(place.slots[0]) ?? 0));
    }
    return offer;
  },

  async quote(offerRef: string, params: QuoteParams, ctx: ConnectorCtx): Promise<Quote> {
    const sw = await loadSwitches(ctx, ID);
    const { place, date } = splitOfferRef(offerRef);
    const parsed = ReservationParamsSchema.safeParse(params);
    if (!parsed.success) throw new ConnectorError("NOT_FOUND", "예약 견적 입력이 맞지 않는다");
    const { startAtMs, partySize } = parsed.data;
    if (startAtMs <= ctx.now.getTime()) throw new ConnectorError("NOT_FOUND", "지난 시각은 예약할 수 없다");
    if (!place.slots.includes(slotTimeMs(startAtMs).hm) || soldOutByRate(sw.soldOutRate, place.id, startAtMs)) {
      throw new ConnectorError("SOLD_OUT", "그 시간은 자리가 없다");
    }
    // offerRef에 날짜가 있으면 고른 시각이 그 날이어야 한다
    if (date !== undefined && formatKstYmd(startAtMs) !== date) {
      throw new ConnectorError("NOT_FOUND", "고른 시각이 offerRef의 날짜와 다르다");
    }
    const unit = sw.priceChanged ? bumpedUnit(place.depositAokrw) : place.depositAokrw;
    // ErrandRouter는 0원 pay를 BadAmount로 되돌린다. 0원 견적은 호재 님 결정(Q-69) 전까지 내지 않는다.
    // 연결 오류 이름(interface.md)에 맞는 것이 없어 가장 가까운 UNAVAILABLE을 쓴다 (예약을 지금은 받을 수 없다는 뜻).
    if (unit === 0n) throw new ConnectorError("UNAVAILABLE", "보증금 0원 예약은 아직 결제할 수 없다 (Q-69)");
    return buildQuote({
      serviceId: ID,
      offerRef: quoteRef(place.id, startAtMs, partySize),
      lines: [makeLine(place.name + " 보증금", 1, unit)],
      expiresAtMs: ctx.now.getTime() + RESERVATION_QUOTE_TTL_MS,
      cancelPolicy: cancelPolicyFor(place, startAtMs),
    });
  },

  async hold(errandRef: string, quote: Quote, ctx: ConnectorCtx): Promise<Hold> {
    const sw = await loadSwitches(ctx, ID);
    assertQuoteIntegrity(quote);
    const { place, startAtMs } = parseQuoteRef(quote.offerRef);
    if (place.confirmBy === "call") {
      // 호출 쪽 잘못이다: 서버가 Candidate.confirmBy를 먼저 보고 'call'이면 hold 대신 call-shop 심부름으로 가야 한다
      throw new ConnectorError("UNAVAILABLE", "잘못된 호출: confirmBy가 call인 가게는 hold를 부르지 않는다 (서버가 confirmBy로 먼저 가른다)");
    }
    const nowMs = ctx.now.getTime();
    const existing = await loadState(ctx, ID, errandRef, ReservationStateSchema);
    if (existing && existing.quoteHash === quote.quoteHash && (existing.phase === "placed" || existing.holdExpiresAtMs > nowMs)) {
      // 같은 errandRef와 견적의 보류는 하나다 (멱등)
      return { holdRef: existing.holdRef, expiresAtMs: existing.holdExpiresAtMs };
    }
    // released(보류 만료로 놓음)와 만료된 held는 새 보류를 받는다. 접수(placed)나 취소(cancelled)된 예약은 안 받는다
    if (existing && existing.phase !== "held" && existing.phase !== "released") {
      throw new ConnectorError("NOT_FOUND", "이미 끝난 예약이다");
    }
    if (soldOutByRate(sw.soldOutRate, place.id, startAtMs)) throw new ConnectorError("SOLD_OUT", "자리가 없다");
    const holdExpiresAtMs = nowMs + RESERVATION_HOLD_MS;
    const holdRef = "RH-" + hashHex(ID + ":" + errandRef + ":" + String(holdExpiresAtMs), 8).toUpperCase();
    const state: ReservationState = {
      phase: "held",
      quoteHash: quote.quoteHash,
      startAtMs,
      amountAokrw: quote.amountAokrw.toString(10),
      holdRef,
      holdExpiresAtMs,
    };
    await asConnectorError(() => requireMock(ctx).state.put(ID, errandRef, state), "목 상태를 쓰지 못했다");
    return { holdRef, expiresAtMs: holdExpiresAtMs };
  },

  async place(errandRef, quote, paid, ctx): Promise<Placement> {
    // 결제는 이미 판정됐다. enabled는 새 요청에만 걸리므로 place는 꺼짐을 보지 않는다 (mock-services.md)
    guard(ctx);
    const existing = await asConnectorError(() => loadState(ctx, ID, errandRef, ReservationStateSchema), "목 상태를 읽지 못했다");
    if (existing?.phase === "placed" && existing.externalRef) {
      if (existing.quoteHash !== quote.quoteHash) {
        throw new ConnectorError("PRICE_CHANGED", "같은 errandRef에 다른 quoteHash로 place가 왔다");
      }
      return { externalRef: existing.externalRef, ...progress(existing, ctx.now.getTime()) };
    }
    if (existing?.phase === "cancelled") throw new ConnectorError("NOT_FOUND", "취소된 예약이다");
    assertPaidMatchesQuote(ID, errandRef, quote, paid);
    const { startAtMs } = parseQuoteRef(quote.offerRef);
    // released(보류가 먼저 만료됐는데 결제가 와 있는 경주)면 돈이 이미 나갔으므로 그대로 접수한다. 이후 취소는 환불 경로를 탄다
    const sw = await peekSwitches(ctx, ID).catch(() => null);
    const nowMs = ctx.now.getTime();
    const confirmDelayMs = (sw?.confirmDelaySec ?? RESERVATION_DEFAULT_CONFIRM_DELAY_SEC) * 1000;
    const state: ReservationState = {
      phase: "placed",
      quoteHash: quote.quoteHash,
      startAtMs,
      amountAokrw: quote.amountAokrw.toString(10),
      holdRef: existing?.holdRef ?? "",
      holdExpiresAtMs: existing?.holdExpiresAtMs ?? nowMs,
      placedAtMs: nowMs,
      confirmDelayMs,
      rejected: roll("reject:" + ID + ":" + errandRef) < (sw?.rejectRate ?? 0),
      externalRef: "RM-" + hashHex(ID + ":" + errandRef, 8).toUpperCase(),
    };
    await asConnectorError(() => requireMock(ctx).state.put(ID, errandRef, state), "목 상태를 쓰지 못했다");
    return { externalRef: state.externalRef ?? "", ...progress(state, nowMs) };
  },

  async cancel(errandRef, ctx): Promise<CancelResult> {
    await peekSwitches(ctx, ID);
    const state = await loadState(ctx, ID, errandRef, ReservationStateSchema);
    if (!state) throw new ConnectorError("NOT_FOUND", "없는 예약");
    if (state.phase === "cancelled") return { cancelled: true, refundable: state.cancelRefundable === true };
    if (state.phase === "released") return { cancelled: true, refundable: false };
    const nowMs = ctx.now.getTime();
    if (state.phase === "held") {
      // 결제 전 보류를 놓는다 (hold.expire 작업). 돌려줄 돈이 없고, 같은 errandRef로 새 보류를 받을 수 있게 released로 둔다
      await asConnectorError(() => requireMock(ctx).state.put(ID, errandRef, { ...state, phase: "released" }), "목 상태를 쓰지 못했다");
      return { cancelled: true, refundable: false };
    }
    // 방문 시각이 지난 예약은 취소할 수 없다
    if (nowMs >= state.startAtMs) return { cancelled: false, reason: "already_done" };
    const status = progress(state, nowMs);
    if (status.outcome === "done") return { cancelled: false, reason: "already_done" };
    const hasDeposit = BigInt(state.amountAokrw) > 0n;
    // 가게가 거절한 예약은 기한과 상관없이 환불. 아니면 방문 24시간 전까지만 환불 (기한 뒤 취소는 되지만 환불 없음)
    const refundable =
      hasDeposit && (status.outcome === "rejected" || nowMs <= state.startAtMs - RESERVATION_REFUND_BEFORE_START_MS);
    // 취소 상태를 먼저 확인했으므로(위 phase cancelled) 다시 불러도 환불은 두 번 나가지 않는다
    if (refundable) await asConnectorError(() => requireMock(ctx).refund(ID, errandRef), "환불을 보내지 못했다");
    await asConnectorError(
      () => requireMock(ctx).state.put(ID, errandRef, { ...state, phase: "cancelled", cancelRefundable: refundable }),
      "목 상태를 쓰지 못했다",
    );
    return { cancelled: true, refundable };
  },

  async status(errandRef, ctx): Promise<ExternalStatus> {
    await peekSwitches(ctx, ID);
    const state = await loadState(ctx, ID, errandRef, ReservationStateSchema);
    if (!state) throw new ConnectorError("NOT_FOUND", "없는 예약");
    return progress(state, ctx.now.getTime());
  },
};

function assertQuoteIntegrity(quote: Quote): void {
  const recomputed = computeQuoteHash({
    serviceId: ID,
    offerRef: quote.offerRef,
    lines: quote.lines,
    amountAokrw: quote.amountAokrw,
    expiresAtMs: quote.expiresAtMs,
  });
  if (recomputed.toLowerCase() !== quote.quoteHash.toLowerCase()) {
    throw new ConnectorError("PRICE_CHANGED", "견적 내용이 해시와 맞지 않는다");
  }
}

