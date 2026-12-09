import type { QuoteParams } from "@yongi/connectors";
import { AppError, formatWon, ServiceId } from "@yongi/shared";
import type { ErrandKind } from "@yongi/shared";
import { z } from "zod";
import type { StoredQuote } from "../../cards/errand-record";
import { defineTool, refString, unwrapData, wrapData } from "./tool";
import type { ToolDeps } from "./tool";
import { reserve } from "./reservation-flow";
import { serviceNameOf } from "./service-names";

/** 결제 심부름 종류 (구독 회차는 구독 모듈, 중고는 단계 7). */
const DRAFT_KINDS = ["order", "reservation", "train"] as const satisfies readonly ErrandKind[];
/** 이미 취소됐거나 실패한 심부름은 쿨다운에 세지 않는다. */
const NOT_COUNTED = new Set(["cancelled", "failed", "blocked"]);

/**
 * 고른 것만 담는다 (금액은 없다: 연결의 견적이 정한다). 종류마다 쓰는 칸이 다르고, 모자라면 모자란 칸을 돌려준다.
 */
const ParamsSchema = z.object({
  qty: z.number().int().min(1).max(20).optional().describe("주문 수량"),
  optionIds: z.array(z.preprocess(unwrapData, z.string().max(80))).max(10).optional().describe("주문 옵션 id (get_offer의 options[].id)"),
  startAtMs: z.number().int().positive().optional().describe("예약 시각 (get_offer의 options[].startAtMs 그대로)"),
  partySize: z.number().int().min(1).max(20).optional().describe("예약 인원"),
  seatClass: z.preprocess(unwrapData, z.string().max(20)).optional().describe("열차 좌석 등급 (get_offer의 options[].id 그대로)"),
  seatCount: z.number().int().min(1).max(9).optional().describe("열차 장수"),
  together: z.boolean().optional().describe("열차 나란히 앉기"),
});
type Params = z.infer<typeof ParamsSchema>;

/** 종류에 맞는 견적 입력으로. 빠진 칸 이름을 함께 돌려준다 (모델이 사용자에게 물을 수 있게). */
function toQuoteParams(kind: ErrandKind, p: Params): { ok: true; params: QuoteParams } | { ok: false; missing: string[] } {
  if (kind === "order") return { ok: true, params: { kind: "order", qty: p.qty ?? 1, optionIds: p.optionIds ?? [] } };
  if (kind === "reservation") {
    const missing = [p.startAtMs === undefined ? "startAtMs" : "", p.partySize === undefined ? "partySize" : ""].filter((x) => x !== "");
    return p.startAtMs === undefined || p.partySize === undefined ? { ok: false, missing } : { ok: true, params: { kind: "reservation", startAtMs: p.startAtMs, partySize: p.partySize } };
  }
  const missing = p.seatClass === undefined ? ["seatClass"] : [];
  return p.seatClass === undefined ? { ok: false, missing } : { ok: true, params: { kind: "train", seatClass: p.seatClass, seatCount: p.seatCount ?? 1, together: p.together ?? false } };
}

/**
 * 결제 심부름의 견적과 확인 카드 (★). 심부름 행과 견적과 금액은 서버가 만든다: 금액은 연결의 `quote`가 정하고 모델은 고른 것(후보, 수량, 옵션)만 넘긴다.
 * 카드의 확인 토큰은 cards가 consent로 발급하고 모델에는 가지 않는다. 결제는 사용자가 카드 버튼을 누른 뒤 서버가 토큰을 검사하고서만 일어난다 (이 도구는 돈을 옮기지 않는다).
 * 심부름 행과 카드는 errand-actions `draft`가 만든다.
 */
export function draftErrandTool(deps: ToolDeps) {
  return defineTool({
    name: "draft_errand",
    description:
      "정해진 후보로 결제 심부름 확인 카드를 띄운다. 금액은 서버가 계산하니 말하지 않고 넣지도 않는다. 사용자가 카드를 누르기 전에는 아무것도 나가지 않는다. serviceId와 offerRef는 검색 결과 그대로, params에는 사용자가 고른 것만.",
    input: z.object({ kind: z.enum(DRAFT_KINDS), serviceId: ServiceId, offerRef: refString, params: ParamsSchema.optional() }),
    emitsCard: true,
    async run(args, ctx) {
      if ((await deps.users.get(ctx.userId)).serverPaused) {
        return { result: { error: "PAUSED", message: "지금 용이가 멈춰 있어서 카드를 만들 수 없다. 사용자에게 멈춤 상태를 알린다" } };
      }
      const asked = toQuoteParams(args.kind, args.params ?? {});
      if (!asked.ok) return { result: { error: "MISSING_PARAMS", missing: asked.missing, message: "빠진 정보가 있다. ask_user로 사용자에게 묻는다" } };

      const payable = deps.connectors.payableFor(args.kind, args.serviceId);
      // 같은 서비스 결제 카드 연속 생성 쿨다운 (agent-runtime.md "인젝션 방어")
      const { errands: recent } = await deps.errands.list(ctx.userId, { tab: "all", limit: 5 });
      if (recent.some((e) => e.serviceId === payable.id && !NOT_COUNTED.has(e.status) && ctx.nowMs - e.createdAtMs < deps.cardCooldownMs)) {
        return { result: { error: "COOLDOWN", message: "방금 같은 서비스의 카드를 띄웠다. 잠시 뒤에 다시 한다. 사용자에게는 그 카드를 확인해 달라고 말한다" } };
      }

      // 예약은 자리를 잡고 카드를 내거나, 전화로 확인할 곳이면 전화 확인 카드를, 자리가 없으면 대안 시간 카드를 낸다 (reservation-flow)
      if (args.kind === "reservation" && asked.params.kind === "reservation") {
        return reserve(deps, ctx, { serviceId: args.serviceId, offerRef: args.offerRef, startAtMs: asked.params.startAtMs, partySize: asked.params.partySize });
      }
      // 견적: 후보의 자세한 내용(가격 확인, 자리)과 견적 모두 서버가 연결에서 받는다
      const offer = await deps.connectors.getOffer(ctx.userId, args.serviceId, args.offerRef);
      if (!offer.available) throw new AppError("OFFER_SOLD_OUT", "자리나 재고가 없다");
      // 전화로 확인해야 하는 곳은 결제 카드를 만들지 않는다 (interface.md: confirmBy 'call'이면 hold 대신 전화 심부름). 전화 도구는 아직 없다
      if (offer.confirmBy === "call") {
        return { result: { error: "CALL_REQUIRED", message: "이곳은 전화로 확인해야 해서 결제 카드를 만들 수 없다. 사용자에게 알리고, 전화는 아직 못 한다고 말한다" } };
      }
      const quote = await deps.connectors.quote(ctx.userId, payable.id, args.offerRef, asked.params);

      const serviceName = serviceNameOf(payable.id);
      const stored: StoredQuote = {
        title: offer.title.text.slice(0, 60),
        sub: serviceName,
        serviceName,
        amountAokrw: quote.amountAokrw.toString(10),
        quoteHash: quote.quoteHash,
        // offerRef는 연결의 견적이 준 값, searchOfferRef는 검색 결과의 후보 id (둘이 다를 수 있다)
        offerRef: quote.offerRef,
        searchOfferRef: args.offerRef,
        // 결제 직전 견적 다시 확인용 (errand-actions confirm): 연결이 받은 입력 그대로
        quoteParams: asked.params,
        ...(args.kind === "order" ? { hasOptions: (offer.options ?? []).length > 0 } : {}),
        // 받는 곳은 가게 이름 (연결이 shopName 칸을 주면 그것, 아니면 후보 제목)
        payeeLabel: shopFieldOf(offer).slice(0, 60) + " (" + serviceName + ")",
        expiresAtMs: quote.expiresAtMs,
        lines: quote.lines.map((l) => ({ label: l.label, qty: l.qty, unitAokrw: l.unitAokrw.toString(10), amountAokrw: l.amountAokrw.toString(10) })),
      };
      // 심부름 만들기와 확인 카드는 errand-actions의 초안이 한다 (서버 멈춤 확인, 상태 이동, 확인 토큰 발급)
      const { errand: created, card } = await deps.errandActions.draft({ userId: ctx.userId, kind: args.kind, serviceId: payable.id, quote: stored });
      return {
        result: {
          ok: true,
          errandId: created.id,
          status: "awaiting_confirm",
          total: formatWon(quote.amountAokrw),
          // 줄 이름은 연결이 준 글이다: 감싸서 준다
          lines: card.lines.map((l) => ({ ...l, label: wrapData({ source: payable.id, text: l.label }) })),
          message: "확인 카드를 띄웠다. 사용자가 카드를 누르기 전에는 아무것도 나가지 않는다. 금액은 위 total 그대로만 말하고, 카드가 떴다고 한 줄로 알린다.",
        },
        card,
      };
    },
  });
}

function shopFieldOf(offer: { title: { text: string }; fields: Record<string, unknown> }): string {
  const shop = offer.fields["shopName"];
  if (typeof shop === "object" && shop !== null && "text" in shop && typeof shop.text === "string" && shop.text.trim() !== "") return shop.text;
  return offer.title.text;
}
