// transport-mock: KTX 예매 목 (SERVICE.md). 열차는 transport-timetable에서 ctx.lookup으로 받고, 좌석과 가격은 목이다. 진짜 표가 아니다.
import { z } from "zod";
import { formatKstHm } from "../core/kst";
import { onchainServiceId } from "@yongi/shared";
import type { MockServiceId } from "@yongi/shared";
import { ConnectorError } from "../core/errors";
import { bumpedUnit, ext, guard, hashHex, loadState, loadSwitches, peekSwitches, requireMock, roll } from "../core/helpers";
import { assertPaidMatchesQuote, buildQuote, makeLine } from "../core/quote-hash";
import type {
  CancelResult, ConnectorCtx, ExternalStatus, Offer, PayableConnector, Placement, Quote, QuoteParams,
} from "../core/types";
import { FARES } from "./fares";

const ID = "transport-mock" satisfies MockServiceId;
const TIMETABLE = "transport-timetable" as const;
export const TRANSPORT_QUOTE_TTL_MS = 10 * 60 * 1000;
export const TRANSPORT_MAX_SEATS = 9;

const TrainParamsSchema = z.object({
  kind: z.literal("train"),
  seatClass: z.string().min(1),
  seatCount: z.number().int().min(1).max(TRANSPORT_MAX_SEATS),
  together: z.boolean(),
});

const TicketStateSchema = z.object({
  quoteHash: z.string(),
  externalRef: z.string(),
  placedAtMs: z.number().int(),
  depAtMs: z.number().int(),
  seatsText: z.string(),
  trainText: z.string(),
  cancelled: z.boolean(),
});
type TicketState = z.infer<typeof TicketStateSchema>;

/** 견적이 묶은 선택: `m:<시간표 offerRef>|<좌석 등급>|<장수>|<together 1 또는 0>`. 해시가 offerRef를 덮어 선택이 해시에 묶인다. */
function quoteRef(offerRef: string, p: { seatClass: string; seatCount: number; together: boolean }): string {
  return "m:" + offerRef + "|" + p.seatClass + "|" + String(p.seatCount) + "|" + (p.together ? "1" : "0");
}
function timetableRefOf(ref: string): string {
  const m = /^m:(.+)\|[^|]+\|\d+\|[01]$/.exec(ref);
  if (!m) throw new ConnectorError("NOT_FOUND", "교통 견적의 offerRef가 아니다");
  return m[1] ?? "";
}

async function lookupTrain(ctx: ConnectorCtx, offerRef: string): Promise<Offer & { train: NonNullable<Offer["train"]> }> {
  if (!ctx.lookup) throw new ConnectorError("UNAVAILABLE", "열차를 찾으려면 ctx.lookup이 있어야 한다");
  const offer = await ctx.lookup.get(TIMETABLE, offerRef);
  if (!offer.train) throw new ConnectorError("NOT_FOUND", "열차 정보가 없는 offerRef");
  return { ...offer, train: offer.train };
}

/** 목 좌석: errandRef로 정한 결정적 배정. together면 같은 줄 옆자리, 아니면 줄을 건너 떨어뜨린다. 진짜 좌석이 아니다. */
function mockSeats(errandRef: string, count: number, together: boolean): string {
  const h = hashHex(ID + ":seat:" + errandRef, 6);
  const car = 1 + (parseInt(h.slice(0, 2), 16) % 8);
  const row = 1 + (parseInt(h.slice(2, 4), 16) % 15);
  const seats: string[] = [];
  for (let i = 0; i < count; i += 1) {
    seats.push(
      together
        ? String(row + Math.floor(i / 4)) + "ABCD"[i % 4]
        : String(row + i * 2) + (i % 2 === 0 ? "A" : "D"),
    );
  }
  return String(car) + "호차 " + seats.join(", ");
}

function progress(state: TicketState, nowMs: number): ExternalStatus {
  if (state.cancelled) return {};
  if (nowMs < state.depAtMs) return { substep: "ticketed", nextStepAtMs: state.depAtMs };
  // 출발 시각이 지나면 done (train.md 흐름 5)
  return { substep: "departed", outcome: "done" };
}

export const transportMock: PayableConnector = {
  id: ID,
  kinds: ["train"],
  capabilities: ["payable"],
  onchainServiceId: onchainServiceId(ID),

  async quote(offerRef: string, params: QuoteParams, ctx: ConnectorCtx): Promise<Quote> {
    const sw = await loadSwitches(ctx, ID);
    const parsed = TrainParamsSchema.safeParse(params);
    if (!parsed.success) throw new ConnectorError("NOT_FOUND", "열차 견적 입력이 맞지 않는다");
    const p = parsed.data;
    const unit = FARES.get(p.seatClass);
    if (unit === undefined) throw new ConnectorError("NOT_FOUND", "없는 좌석 등급");
    const offer = await lookupTrain(ctx, offerRef);
    if (offer.train.depAtMs <= ctx.now.getTime()) throw new ConnectorError("NOT_FOUND", "이미 출발한 열차");
    if (!offer.available || roll("soldout:" + ID + ":" + offerRef + ":" + p.seatClass) < sw.soldOutRate) {
      throw new ConnectorError("SOLD_OUT", "매진");
    }
    const t = offer.train;
    const label = t.depStation + " " + formatKstHm(t.depAtMs) + " 출발, " + t.arrStation + " " + formatKstHm(t.arrAtMs) + " 도착 " + t.trainType + " " + p.seatClass;
    return buildQuote({
      serviceId: ID,
      offerRef: quoteRef(offerRef, p),
      lines: [makeLine(label, p.seatCount, sw.priceChanged ? bumpedUnit(unit) : unit)],
      expiresAtMs: ctx.now.getTime() + TRANSPORT_QUOTE_TTL_MS,
      cancelPolicy: {
        cancellableUntilMs: t.depAtMs,
        refundableUntilMs: t.depAtMs,
        text: ext(ID, "출발 전까지 취소하면 돌려받아요"),
      },
    });
  },

  async place(errandRef, quote, paid, ctx): Promise<Placement> {
    await loadSwitches(ctx, ID);
    assertPaidMatchesQuote(ID, errandRef, quote, paid);
    const existing = await loadState(ctx, ID, errandRef, TicketStateSchema);
    const info = (s: TicketState): Placement["info"] => [
      { label: "열차", value: ext(ID, s.trainText) },
      { label: "좌석", value: ext(ID, s.seatsText) },
    ];
    if (existing) return { externalRef: existing.externalRef, ...progress(existing, ctx.now.getTime()), info: info(existing) };
    const parsedRef = /^m:(.+)\|([^|]+)\|(\d+)\|([01])$/.exec(quote.offerRef);
    if (!parsedRef) throw new ConnectorError("NOT_FOUND", "교통 견적의 offerRef가 아니다");
    const offer = await lookupTrain(ctx, timetableRefOf(quote.offerRef));
    const t = offer.train;
    const state: TicketState = {
      quoteHash: quote.quoteHash,
      externalRef: "TM-" + hashHex(ID + ":" + errandRef, 8).toUpperCase(),
      placedAtMs: ctx.now.getTime(),
      depAtMs: t.depAtMs,
      seatsText: mockSeats(errandRef, Number(parsedRef[3]), parsedRef[4] === "1"),
      trainText: t.depStation + " " + formatKstHm(t.depAtMs) + " 출발, " + t.arrStation + " " + formatKstHm(t.arrAtMs) + " 도착 " + t.trainType,
      cancelled: false,
    };
    await requireMock(ctx).state.put(ID, errandRef, state);
    return { externalRef: state.externalRef, ...progress(state, state.placedAtMs), info: info(state) };
  },

  async cancel(errandRef, ctx): Promise<CancelResult> {
    await peekSwitches(ctx, ID);
    const state = await loadState(ctx, ID, errandRef, TicketStateSchema);
    if (!state) throw new ConnectorError("NOT_FOUND", "없는 예매");
    if (state.cancelled) return { cancelled: true, refundable: true };
    if (ctx.now.getTime() >= state.depAtMs) return { cancelled: false, reason: "already_done" };
    await requireMock(ctx).refund(ID, errandRef);
    await requireMock(ctx).state.put(ID, errandRef, { ...state, cancelled: true });
    return { cancelled: true, refundable: true };
  },

  async status(errandRef, ctx): Promise<ExternalStatus> {
    await peekSwitches(ctx, ID);
    guard(ctx);
    const state = await loadState(ctx, ID, errandRef, TicketStateSchema);
    if (!state) throw new ConnectorError("NOT_FOUND", "없는 예매");
    return progress(state, ctx.now.getTime());
  },
};
