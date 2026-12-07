// transport-mock: KTX 예매 목 (SERVICE.md). 열차는 transport-timetable에서 ctx.lookup으로 받고, 좌석과 가격은 목이다. 진짜 표가 아니다.
import { z } from "zod";
import { formatKstHm, kstStartMs } from "../core/kst";
import { onchainServiceId } from "@yongi/shared";
import type { MockServiceId } from "@yongi/shared";
import { ConnectorError } from "../core/errors";
import { asConnectorError, bumpedUnit, ext, guard, hashHex, loadState, loadSwitches, peekSwitches, requireMock, roll } from "../core/helpers";
import { assertPaidMatchesQuote, buildQuote, makeLine } from "../core/quote-hash";
import type {
  CancelResult, ConnectorCtx, ExternalStatus, Offer, OfferOption, PayableConnector, Placement, Quote, QuoteParams,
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
/**
 * 견적이 묶은 값에서 출발 시각, 좌석 조건, 열차 글을 읽는다 (offerRef와 줄 이름은 quoteHash가 덮는다).
 * 읽지 못해도 던지지 않는다: 돈이 나간 뒤라 취소할 수 있는 상태를 남겨야 한다. 이때 출발 시각은 아주 먼 미래로 두어 취소(환불)가 열려 있게 한다.
 */
function parseBoundQuote(quote: Quote): { depAtMs: number; seatCount: number; together: boolean; trainText: string } {
  const m = /^m:t:[^:]+:[^:]+:(\d{4}-\d{2}-\d{2}):(\d{2})(\d{2})\|[^|]+\|(\d+)\|([01])$/.exec(quote.offerRef);
  const depAtMs = m ? kstStartMs(m[1], (m[2] ?? "") + ":" + (m[3] ?? "")) : undefined;
  const firstLine = quote.lines[0]?.label;
  return {
    depAtMs: depAtMs ?? Number.MAX_SAFE_INTEGER,
    seatCount: Math.max(1, Math.min(TRANSPORT_MAX_SEATS, m ? Number(m[4]) : 1)),
    together: m?.[5] === "1",
    trainText: firstLine ?? "열차",
  };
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

  /** 좌석 등급마다 한 장 값과 매진 여부. 목 값이고 견적과 같은 규칙(매진, 가격 바뀜 스위치)을 따른다. */
  async offerOptions(offerRef: string, ctx: ConnectorCtx): Promise<OfferOption[]> {
    guard(ctx);
    const out: OfferOption[] = [];
    // 이미 떠난 열차는 던지지 않고 전부 살 수 없다고 알린다
    const train = (await lookupTrain(ctx, offerRef)).train;
    if (train.depAtMs <= ctx.now.getTime()) return [...FARES].map(([seatClass, unit]) => ({ id: seatClass, label: ext(ID, seatClass), priceAokrw: unit, available: false }));
    for (const [seatClass, unit] of FARES) {
      try {
        const q = await this.quote(offerRef, { kind: "train", seatClass, seatCount: 1, together: false }, ctx);
        out.push({ id: seatClass, label: ext(ID, seatClass), priceAokrw: q.lines[0]?.unitAokrw ?? unit, available: true });
      } catch (e) {
        if (!(e instanceof ConnectorError) || e.code !== "SOLD_OUT") throw e;
        out.push({ id: seatClass, label: ext(ID, seatClass), priceAokrw: unit, available: false });
      }
    }
    return out;
  },

  async place(errandRef, quote, paid, ctx): Promise<Placement> {
    // 결제는 이미 판정됐다. enabled는 새 요청에만 걸리므로 place는 꺼짐을 보지 않는다 (mock-services.md).
    // 견적이 묶은 것(출발 시각, 열차 글, 좌석 조건)만 쓰고 시간표를 다시 찾지 않는다.
    guard(ctx);
    const info = (s: TicketState): Placement["info"] => [
      { label: "열차", value: ext(ID, s.trainText) },
      { label: "좌석", value: ext(ID, s.seatsText) },
    ];
    const existing = await asConnectorError(() => loadState(ctx, ID, errandRef, TicketStateSchema), "목 상태를 읽지 못했다");
    if (existing) {
      if (existing.quoteHash !== quote.quoteHash) {
        throw new ConnectorError("PRICE_CHANGED", "같은 errandRef에 다른 quoteHash로 place가 왔다");
      }
      return { externalRef: existing.externalRef, ...progress(existing, ctx.now.getTime()), info: info(existing) };
    }
    assertPaidMatchesQuote(ID, errandRef, quote, paid);
    // 여기부터는 돈이 나간 뒤다: 무엇이 어긋나도 취소(환불)할 수 있는 상태를 반드시 남긴다
    const bound = parseBoundQuote(quote);
    const state: TicketState = {
      quoteHash: quote.quoteHash,
      externalRef: "TM-" + hashHex(ID + ":" + errandRef, 8).toUpperCase(),
      placedAtMs: ctx.now.getTime(),
      depAtMs: bound.depAtMs,
      seatsText: mockSeats(errandRef, bound.seatCount, bound.together),
      trainText: bound.trainText,
      cancelled: false,
    };
    await asConnectorError(() => requireMock(ctx).state.put(ID, errandRef, state), "목 상태를 쓰지 못했다");
    return { externalRef: state.externalRef, ...progress(state, state.placedAtMs), info: info(state) };
  },

  async cancel(errandRef, ctx): Promise<CancelResult> {
    await peekSwitches(ctx, ID);
    const state = await loadState(ctx, ID, errandRef, TicketStateSchema);
    if (!state) throw new ConnectorError("NOT_FOUND", "없는 예매");
    if (state.cancelled) return { cancelled: true, refundable: true };
    if (ctx.now.getTime() >= state.depAtMs) return { cancelled: false, reason: "already_done" };
    // 취소 상태를 먼저 확인했으므로(위 state.cancelled) 다시 불러도 환불은 두 번 나가지 않는다
    await asConnectorError(() => requireMock(ctx).refund(ID, errandRef), "환불을 보내지 못했다");
    await asConnectorError(() => requireMock(ctx).state.put(ID, errandRef, { ...state, cancelled: true }), "목 상태를 쓰지 못했다");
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
