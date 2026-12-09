import { AppError, formatWon, kstParts } from "@yongi/shared";
import type { ConfirmCard, ServiceId } from "@yongi/shared";
import type { StoredQuote } from "../../cards/errand-record";
import type { ErrandRecord } from "../../cards/errand-record";
import { createCallErrand } from "./call-draft";
import { serviceNameOf } from "./service-names";
import type { ToolDeps, ToolOutput } from "./tool";
import { wrapData } from "./tool";

export type ReservationRequest = { serviceId: ServiceId; offerRef: string; startAtMs: number; partySize: number };

/** 시각 글 ("7시", "7시 반", "7시 10분"): 대안 카드(ReserveNoSeat)의 시간 글. */
export function hourText(ms: number): string {
  const p = kstParts(ms);
  const h = p.hour === 0 ? 12 : p.hour > 12 ? p.hour - 12 : p.hour;
  return h + "시" + (p.minute === 0 ? "" : p.minute === 30 ? " 반" : " " + p.minute + "분");
}

const WEEKDAY = ["일", "월", "화", "수", "목", "금", "토"];
/** "금요일 7시" (ReserveOptions 줄). */
export function whenText(ms: number): string {
  return WEEKDAY[kstParts(ms).weekday] + "요일 " + hourText(ms);
}

/** 예약 심부름의 견적과 첫 카드 (draft_errand의 예약 길, ReserveOptions에서 고른 뒤, 전화 확인이 끝난 뒤가 같이 쓴다). */
export async function reserve(deps: ToolDeps, ctx: { userId: string }, req: ReservationRequest): Promise<ToolOutput> {
  const payable = deps.connectors.payableFor("reservation", req.serviceId);
  const offer = await deps.connectors.getOffer(ctx.userId, req.serviceId, req.offerRef);
  const serviceName = serviceNameOf(payable.id);

  const stored = async (startAtMs: number): Promise<StoredQuote> => {
    const params = { kind: "reservation" as const, startAtMs, partySize: req.partySize };
    const quote = await deps.connectors.quote(ctx.userId, payable.id, req.offerRef, params);
    return {
      title: offer.title.text.slice(0, 60),
      sub: serviceName,
      serviceName,
      amountAokrw: quote.amountAokrw.toString(10),
      quoteHash: quote.quoteHash,
      offerRef: quote.offerRef,
      searchOfferRef: req.offerRef,
      quoteParams: params,
      payeeLabel: offer.title.text.slice(0, 60) + " (" + serviceName + ")",
      expiresAtMs: quote.expiresAtMs,
      ...(quote.cancelPolicy?.refundableUntilMs === null || quote.cancelPolicy?.refundableUntilMs === undefined ? {} : { refundDeadlineMs: quote.cancelPolicy.refundableUntilMs }),
      lines: quote.lines.map((l) => ({ label: l.label, qty: l.qty, unitAokrw: l.unitAokrw.toString(10), amountAokrw: l.amountAokrw.toString(10) })),
    };
  };
  const cardResult = (errand: ErrandRecord, card: ConfirmCard, extra: Record<string, unknown> = {}): ToolOutput => ({
    result: {
      ok: true,
      errandId: errand.id,
      status: "awaiting_confirm",
      total: formatWon(BigInt(errand.amountAokrw ?? 0n)),
      lines: card.lines.map((l) => ({ ...l, label: wrapData({ source: payable.id, text: l.label }) })),
      ...extra,
      message: "확인 카드를 띄웠다. 자리는 10분 동안 잡아 뒀고 사용자가 카드를 누르기 전에는 아무것도 나가지 않는다. 금액은 total 그대로만 말하고, 카드가 떴다고 한 줄로 알린다.",
    },
    card,
  });

  // 원한 시간에 연결이 견적부터 자리 없음(매진)이라고 하면 심부름을 만들기 전에 바로 대안으로 간다
  let firstQuote: StoredQuote | undefined;
  try {
    firstQuote = await stored(req.startAtMs);
  } catch (e) {
    if (!(e instanceof AppError) || e.code !== "OFFER_SOLD_OUT") throw e;
  }
  const first = firstQuote === undefined ? undefined : await deps.errandActions.draftReservation({ userId: ctx.userId, kind: "reservation", serviceId: payable.id, quote: firstQuote });
  if (first?.kind === "card") return cardResult(first.errand, first.card);

  if (first?.kind === "call_required") {
    // 전화로 확인하는 가게: 전화 확인 카드를 먼저 띄운다. 이 예약은 planning에 두고, 전화가 끝나면 이어간다 (follow-ups)
    const target = offer.placeRef === undefined ? undefined : await deps.calls.resolveTarget(offer.placeRef);
    if (target === undefined) {
      await deps.errands.applyEvent(first.errand.id, { type: "declined", source: "server" }).catch(() => undefined);
      return { result: { error: "CALL_NUMBER_NOT_ALLOWED", message: "전화로 확인해야 하는 곳인데 아직 전화를 걸 수 없는 곳이다. 사용자에게 그렇게 말한다" } };
    }
    const when = whenText(req.startAtMs);
    const { errandId, card } = await createCallErrand(deps, ctx, target, {
      placeRef: offer.placeRef ?? "",
      purpose: "예약 자리 확인",
      questions: [when + ", " + req.partySize + "명 자리가 있는지"],
      parentId: first.errand.id,
    });
    return {
      result: { ok: true, callRequired: true, callErrandId: errandId, reservationErrandId: first.errand.id, message: "전화로 자리를 확인해야 하는 곳이라 전화 확인 카드를 띄웠다. 사용자가 누르면 건다. 통화가 끝나면 서버가 보증금 확인 카드를 이어서 띄운다. 카드가 떴다고 한 줄로 알린다." },
      card,
      // 멈춘 뒤에 끝나 카드를 닫을 때 (DR-94): 전화 확인 심부름과 그 부모 예약(planning에 남아 있다) 둘 다 그만둔다
      onDropped: async () => {
        await deps.errands.applyEvent(errandId, { type: "declined", source: "server" }).catch(() => undefined);
        await deps.errands.applyEvent(first.errand.id, { type: "declined", source: "server" }).catch(() => undefined);
      },
    };
  }

  // 자리 없음: 되는 가장 가까운 다른 시간을 찾아 대안 카드로 (되는 시간이 없으면 알린다)
  if (first !== undefined) await deps.errands.applyEvent(first.errand.id, { type: "declined", source: "server" }).catch(() => undefined);
  const alt = (offer.options ?? [])
    .filter((o) => o.available && o.startAtMs !== undefined && o.startAtMs !== req.startAtMs)
    .sort((a, b) => Math.abs((a.startAtMs ?? 0) - req.startAtMs) - Math.abs((b.startAtMs ?? 0) - req.startAtMs))[0];
  if (alt?.startAtMs === undefined) {
    return { result: { error: "OFFER_SOLD_OUT", message: "그 시간에 자리가 없고 같은 날 되는 시간도 없다. 사용자에게 다른 날이나 다른 가게를 권한다" } };
  }
  const second = await deps.errandActions.draftReservationAlternative({
    userId: ctx.userId,
    kind: "reservation",
    serviceId: payable.id,
    quote: await stored(alt.startAtMs),
    noSeat: { wantedHourText: hourText(req.startAtMs), altHourText: hourText(alt.startAtMs) },
  });
  if (second.kind !== "card") throw new AppError("OFFER_SOLD_OUT", "대안 시간에도 카드를 만들 수 없다");
  return cardResult(second.errand, second.card, { noSeat: { wanted: hourText(req.startAtMs), alternative: hourText(alt.startAtMs) } });
}
