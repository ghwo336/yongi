// order-mock: 음식 주문 목 (SERVICE.md). 목 상태와 스위치는 ctx.mock으로만 읽고 쓴다.
import { z } from "zod";
import { formatWon, onchainServiceId } from "@yongi/shared";
import type { MockServiceId } from "@yongi/shared";
import { ConnectorError } from "../core/errors";
import {
  applyLimit, asConnectorError, bumpedUnit, ext, guard, hashHex, includesText, loadState, loadSwitches, peekSwitches, requireMock, roll,
} from "../core/helpers";
import { assertPaidMatchesQuote, buildQuote, makeLine } from "../core/quote-hash";
import type {
  CancelResult, Candidate, ConnectorCtx, ExternalStatus, Offer, PayableConnector, Placement, Quote, QuoteParams,
  SearchableConnector, SearchInput,
} from "../core/types";
import { MENUS, SHOP_NAME, findMenu } from "./menus";
import type { Menu } from "./menus";

const ID = "order-mock" satisfies MockServiceId;
export const ORDER_QUOTE_TTL_MS = 10 * 60 * 1000;
/** 접수 뒤 이 시간까지만 취소된다 (services/order-mock.md). */
export const ORDER_CANCEL_WINDOW_MS = 60 * 1000;
/** stepSec 스위치가 없을 때 단계 시간. 위키가 정하지 않은 목 기본값. */
export const ORDER_DEFAULT_STEP_SEC = 30;
export const ORDER_MAX_QTY = 20;

const STEPS = ["accepted", "cooking", "delivering", "arrived"] as const;

const OrderParamsSchema = z.object({
  kind: z.literal("order"),
  qty: z.number().int().min(1).max(ORDER_MAX_QTY),
  optionIds: z.array(z.string()),
});

const OrderStateSchema = z.object({
  placedAtMs: z.number().int(),
  stepMs: z.number().int().nonnegative(),
  rejected: z.boolean(),
  quoteHash: z.string(),
  externalRef: z.string(),
  cancelled: z.boolean(),
});
type OrderState = z.infer<typeof OrderStateSchema>;

function progress(state: OrderState, nowMs: number): ExternalStatus {
  if (state.cancelled) return {};
  const elapsed = Math.max(0, nowMs - state.placedAtMs);
  const idx = state.stepMs === 0 ? STEPS.length - 1 : Math.min(STEPS.length - 1, Math.floor(elapsed / state.stepMs));
  if (state.rejected) {
    if (idx >= 1) return { outcome: "rejected" };
    return { substep: "accepted", nextStepAtMs: state.placedAtMs + state.stepMs };
  }
  if (idx >= STEPS.length - 1) return { substep: "arrived", outcome: "done" };
  return { substep: STEPS[idx] ?? "accepted", nextStepAtMs: state.placedAtMs + (idx + 1) * state.stepMs };
}

function candidateOf(menu: Menu, available: boolean): Candidate {
  const optionText = menu.options.map((o) => o.label + " " + formatWon(o.priceAokrw)).join(", ");
  return {
    serviceId: ID,
    offerRef: menu.id,
    title: ext(ID, SHOP_NAME + " " + menu.name),
    priceAokrw: menu.unitAokrw,
    available,
    fields: {
      menuName: ext(ID, menu.name),
      price: ext(ID, formatWon(menu.unitAokrw)),
      options: ext(ID, optionText),
      shopName: ext(ID, SHOP_NAME),
    },
  };
}

async function availability(ctx: ConnectorCtx, menu: Menu): Promise<boolean> {
  const sw = await loadSwitches(ctx, ID);
  return roll("soldout:" + ID + ":" + menu.id) >= sw.soldOutRate;
}

export const orderMock: SearchableConnector & PayableConnector = {
  id: ID,
  kinds: ["order"],
  capabilities: ["searchable", "payable"],
  onchainServiceId: onchainServiceId(ID),

  async search(input: SearchInput, ctx: ConnectorCtx): Promise<Candidate[]> {
    guard(ctx);
    await loadSwitches(ctx, ID);
    if (input.kind !== "order") return [];
    const recentMenus = (input.recent ?? [])
      .filter((r) => r.serviceId === ID)
      .map((r) => findMenu(r.offerRef))
      .filter((m): m is Menu => m !== undefined);
    const pool: Menu[] = recentMenus.length > 0 ? [...new Map(recentMenus.map((m) => [m.id, m])).values()] : [...MENUS];
    const query = input.query?.trim();
    const max = input.constraints.maxAmountAokrw;
    const found: Candidate[] = [];
    for (const menu of pool) {
      if (recentMenus.length === 0 && query && !includesText(menu.name + " " + SHOP_NAME, query)) continue;
      if (max !== undefined && menu.unitAokrw > max) continue;
      found.push(candidateOf(menu, await availability(ctx, menu)));
    }
    return applyLimit(found, input.limit);
  },

  async getOffer(offerRef: string, ctx: ConnectorCtx): Promise<Offer> {
    guard(ctx);
    const menu = findMenu(offerRef);
    if (!menu) throw new ConnectorError("NOT_FOUND", "없는 메뉴");
    const available = await availability(ctx, menu);
    return {
      ...candidateOf(menu, available),
      options: menu.options.map((o) => ({
        id: o.id,
        label: ext(ID, o.label),
        priceAokrw: o.priceAokrw,
        available,
      })),
    };
  },

  async quote(offerRef: string, params: QuoteParams, ctx: ConnectorCtx): Promise<Quote> {
    const sw = await loadSwitches(ctx, ID);
    const menu = findMenu(offerRef);
    if (!menu) throw new ConnectorError("NOT_FOUND", "없는 메뉴");
    const parsed = OrderParamsSchema.safeParse(params);
    if (!parsed.success) throw new ConnectorError("NOT_FOUND", "주문 견적 입력이 맞지 않는다");
    if (roll("soldout:" + ID + ":" + menu.id) < sw.soldOutRate) throw new ConnectorError("SOLD_OUT", "매진");
    const bump = (v: bigint): bigint => (sw.priceChanged ? bumpedUnit(v) : v);
    // 줄 이름에 수량을 붙인다 (시안 Confirm "김밥 2줄"). 하나면 이름만 ("어묵")
    const qty = parsed.data.qty;
    const lines = [makeLine(qty > 1 ? menu.name + " " + qty + menu.unit : menu.name, qty, bump(menu.unitAokrw))];
    for (const optionId of [...new Set(parsed.data.optionIds)]) {
      const option = menu.options.find((o) => o.id === optionId);
      if (!option) throw new ConnectorError("NOT_FOUND", "없는 옵션");
      lines.push(makeLine(option.label, 1, bump(option.priceAokrw)));
    }
    return buildQuote({ serviceId: ID, offerRef, lines, expiresAtMs: ctx.now.getTime() + ORDER_QUOTE_TTL_MS });
  },

  async place(errandRef, quote, paid, ctx): Promise<Placement> {
    // 결제는 이미 판정됐다. enabled 스위치는 새 요청에만 걸리므로 place는 꺼짐을 보지 않는다 (mock-services.md)
    guard(ctx);
    const existing = await asConnectorError(() => loadState(ctx, ID, errandRef, OrderStateSchema), "목 상태를 읽지 못했다");
    if (existing) {
      // 같은 errandRef로 다시 와도 새 주문을 만들지 않고 첫 결과를 돌려준다 (멱등). 다른 견적이면 알린다
      if (existing.quoteHash !== quote.quoteHash) {
        throw new ConnectorError("PRICE_CHANGED", "같은 errandRef에 다른 quoteHash로 place가 왔다");
      }
      return { externalRef: existing.externalRef, ...progress(existing, ctx.now.getTime()) };
    }
    assertPaidMatchesQuote(ID, errandRef, quote, paid);
    const sw = await peekSwitches(ctx, ID).catch(() => null);
    const stepMs = (sw?.stepSec ?? ORDER_DEFAULT_STEP_SEC) * 1000;
    const state: OrderState = {
      placedAtMs: ctx.now.getTime(),
      stepMs,
      rejected: roll("reject:" + ID + ":" + errandRef) < (sw?.rejectRate ?? 0),
      quoteHash: quote.quoteHash,
      externalRef: "OM-" + hashHex(ID + ":" + errandRef, 8).toUpperCase(),
      cancelled: false,
    };
    await asConnectorError(() => requireMock(ctx).state.put(ID, errandRef, state), "목 상태를 쓰지 못했다");
    return { externalRef: state.externalRef, ...progress(state, state.placedAtMs) };
  },

  async cancel(errandRef, ctx): Promise<CancelResult> {
    await peekSwitches(ctx, ID);
    const state = await loadState(ctx, ID, errandRef, OrderStateSchema);
    if (!state) throw new ConnectorError("NOT_FOUND", "없는 주문");
    if (state.cancelled) return { cancelled: true, refundable: true };
    const nowMs = ctx.now.getTime();
    const status = progress(state, nowMs);
    if (status.outcome === "done") return { cancelled: false, reason: "already_done" };
    // 가게가 거절한 주문은 1분이 지났어도 취소(환불)된다
    if (status.outcome !== "rejected" && nowMs - state.placedAtMs > ORDER_CANCEL_WINDOW_MS) {
      return { cancelled: false, reason: "too_late" };
    }
    // 취소 상태를 먼저 확인했으므로(위 state.cancelled) 다시 불러도 환불은 두 번 나가지 않는다
    await asConnectorError(() => requireMock(ctx).refund(ID, errandRef), "환불을 보내지 못했다");
    await asConnectorError(() => requireMock(ctx).state.put(ID, errandRef, { ...state, cancelled: true }), "목 상태를 쓰지 못했다");
    return { cancelled: true, refundable: true };
  },

  async status(errandRef, ctx): Promise<ExternalStatus> {
    await peekSwitches(ctx, ID);
    const state = await loadState(ctx, ID, errandRef, OrderStateSchema);
    if (!state) throw new ConnectorError("NOT_FOUND", "없는 주문");
    return progress(state, ctx.now.getTime());
  },
};
