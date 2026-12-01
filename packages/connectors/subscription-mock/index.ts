// subscription-mock: 정기 결제(커피 구독) 목 (SERVICE.md). 구독 행과 주기는 서버 subscriptions 모듈이 갖는다. 이 연결은 회차 견적과 접수만 한다.
import { z } from "zod";
import { formatWon, onchainServiceId } from "@yongi/shared";
import type { MockServiceId } from "@yongi/shared";
import { ConnectorError } from "../core/errors";
import { applyLimit, asConnectorError, bumpedUnit, ext, guard, hashHex, includesText, loadState, loadSwitches, requireMock } from "../core/helpers";
import { assertPaidMatchesQuote, buildQuote, makeLine } from "../core/quote-hash";
import type {
  Candidate, ConnectorCtx, Offer, PayableConnector, Placement, Quote, QuoteParams, SearchableConnector, SearchInput,
} from "../core/types";
import { PRODUCTS, findProduct } from "./products";
import type { Product } from "./products";

const ID = "subscription-mock" satisfies MockServiceId;
/** 회차 확인을 누를 수 있는 시간과 같게 둔 견적 만료 (subscription.md: 기본 12시간). */
export const SUBSCRIPTION_QUOTE_TTL_MS = 12 * 60 * 60 * 1000;

const RoundParamsSchema = z.object({
  kind: z.literal("subscription_charge"),
  subscriptionId: z.string().min(1),
  round: z.number().int().min(1),
});

const RoundStateSchema = z.object({ quoteHash: z.string(), externalRef: z.string(), placedAtMs: z.number().int() });

function candidateOf(p: Product): Candidate {
  return {
    serviceId: ID,
    offerRef: p.id,
    title: ext(ID, p.name),
    sub: ext(ID, p.schedule),
    priceAokrw: p.unitAokrw,
    available: true,
    fields: {
      productName: ext(ID, p.name),
      price: ext(ID, formatWon(p.unitAokrw)),
      schedule: ext(ID, p.schedule),
    },
  };
}

export const subscriptionMock: SearchableConnector & PayableConnector = {
  id: ID,
  kinds: ["subscription_charge"],
  capabilities: ["searchable", "payable"],
  onchainServiceId: onchainServiceId(ID),

  async search(input: SearchInput, ctx: ConnectorCtx): Promise<Candidate[]> {
    guard(ctx);
    await loadSwitches(ctx, ID);
    if (input.kind !== "subscription_charge") return [];
    const query = input.query?.trim();
    const max = input.constraints.maxAmountAokrw;
    const found = PRODUCTS.filter((p) => (!query || includesText(p.name, query)) && (max === undefined || p.unitAokrw <= max)).map(candidateOf);
    return applyLimit(found, input.limit);
  },

  async getOffer(offerRef: string, ctx: ConnectorCtx): Promise<Offer> {
    guard(ctx);
    await loadSwitches(ctx, ID);
    const product = findProduct(offerRef);
    if (!product) throw new ConnectorError("NOT_FOUND", "없는 상품");
    return candidateOf(product);
  },

  /** 회차마다 새 견적: 줄 이름에 회차가 들어가 회차마다 해시가 다르다. 구독 행의 존재는 서버가 안다 (연결은 subscriptionId를 믿고 쓴다). */
  async quote(offerRef: string, params: QuoteParams, ctx: ConnectorCtx): Promise<Quote> {
    // 구독처가 서비스를 끝냈으면(enabled false) UNAVAILABLE: 서버가 구독을 ended로 둔다 (subscription.md 예외 표)
    const sw = await loadSwitches(ctx, ID);
    const product = findProduct(offerRef);
    if (!product) throw new ConnectorError("NOT_FOUND", "없는 상품");
    const parsed = RoundParamsSchema.safeParse(params);
    if (!parsed.success) throw new ConnectorError("NOT_FOUND", "회차 견적 입력이 맞지 않는다");
    const unit = sw.priceChanged ? bumpedUnit(product.unitAokrw) : product.unitAokrw;
    return buildQuote({
      serviceId: ID,
      // 구독 id는 화면에 나가는 줄 이름이 아니라 offerRef에 묶는다 (해시가 덮는다)
      offerRef: offerRef + "@" + parsed.data.subscriptionId,
      lines: [makeLine(product.name + " " + String(parsed.data.round) + "회차", 1, unit)],
      expiresAtMs: ctx.now.getTime() + SUBSCRIPTION_QUOTE_TTL_MS,
    });
  },

  async place(errandRef, quote, paid, ctx): Promise<Placement> {
    // 결제는 이미 판정됐다. enabled는 새 요청에만 걸리므로 place는 꺼짐을 보지 않는다 (mock-services.md)
    guard(ctx);
    const existing = await asConnectorError(() => loadState(ctx, ID, errandRef, RoundStateSchema), "목 상태를 읽지 못했다");
    if (existing) {
      if (existing.quoteHash !== quote.quoteHash) {
        throw new ConnectorError("PRICE_CHANGED", "같은 errandRef에 다른 quoteHash로 place가 왔다");
      }
      return { externalRef: existing.externalRef, outcome: "done" };
    }
    assertPaidMatchesQuote(ID, errandRef, quote, paid);
    const state = {
      quoteHash: quote.quoteHash,
      externalRef: "SM-" + hashHex(ID + ":" + errandRef, 8).toUpperCase(),
      placedAtMs: ctx.now.getTime(),
    };
    await asConnectorError(() => requireMock(ctx).state.put(ID, errandRef, state), "목 상태를 쓰지 못했다");
    // 구독 회차는 외부 진행이 없다: 결제 확인에서 바로 done (interface.md ExternalStatus)
    return { externalRef: state.externalRef, outcome: "done" };
  },
};
