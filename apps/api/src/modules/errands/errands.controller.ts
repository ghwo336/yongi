import { Controller, Inject } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { API_ROUTES } from "@yongi/shared";
import type { ErrandView, Receipt, TranscriptLine } from "@yongi/shared";
import { Api, RouteParams, RouteQuery } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { EVENTS } from "../../common/events";
import type { ErrandMarketFactsQuery } from "../../common/events";
import type { ErrandRecord } from "../cards/errand-record";
import { CardsService } from "../cards/cards.service";
import type { MarketErrandFacts } from "../cards/market-view";
import { ErrandsService } from "./errands.service";

/** HTTP만: 검증, 권한, 서비스 호출, 응답. 화면 글은 cards가 만든다. */
@Controller()
export class ErrandsController {
  constructor(
    @Inject(ErrandsService) private readonly errands: ErrandsService,
    @Inject(CardsService) private readonly cards: CardsService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  /** 중고 줄의 재료 (DR-110): market이 사건으로 답한다. 판매, 구매 심부름이 없으면 묻지 않는다. 받는 쪽이 실패하면 지금 모양으로 그린다. */
  private async marketFacts(userId: string, errands: readonly ErrandRecord[]): Promise<Map<string, MarketErrandFacts>> {
    const market = errands.filter((e) => e.kind === "sell" || e.kind === "buy");
    const out = new Map<string, MarketErrandFacts>();
    if (market.length === 0) return out;
    const answers = (await this.events.emitAsync(EVENTS.errandMarketFacts, { userId, errands: market } satisfies ErrandMarketFactsQuery)) as unknown[];
    for (const answer of answers) if (answer instanceof Map) for (const [id, facts] of answer as Map<string, MarketErrandFacts>) out.set(id, facts);
    return out;
  }

  @Api(API_ROUTES.errandsList)
  async list(
    @CurrentUser() user: AuthUser,
    @RouteQuery(API_ROUTES.errandsList) query: { tab?: "all" | "running" | "done" | "failed"; cursor?: string },
  ): Promise<{ errands: ErrandView[]; nextCursor?: string }> {
    const page = await this.errands.list(user.userId, query);
    const market = await this.marketFacts(user.userId, page.errands);
    return { errands: page.errands.map((e) => this.cards.view(e, { ...(market.has(e.id) ? { market: market.get(e.id) as MarketErrandFacts } : {}) })), ...(page.nextCursor === undefined ? {} : { nextCursor: page.nextCursor }) };
  }

  // 정해진 경로(stats)는 `:id`보다 먼저 선언한다
  @Api(API_ROUTES.errandsStats)
  stats(@CurrentUser() user: AuthUser): Promise<{ doneCount: number }> {
    return this.errands.stats(user.userId);
  }

  @Api(API_ROUTES.errandsGet)
  async get(
    @CurrentUser() user: AuthUser,
    @RouteParams(API_ROUTES.errandsGet) params: { id: string },
  ): Promise<{ errand: ErrandView; receipt?: Receipt; refundReceipt?: Receipt; call?: { transcript: TranscriptLine[] }; cancellable: boolean }> {
    const detail = await this.errands.getDetail(user.userId, params.id);
    const market = (await this.marketFacts(user.userId, [detail.errand])).get(detail.errand.id);
    return {
      errand: this.cards.view(detail.errand, { detail: true, events: detail.events, ...(detail.refundReceipt === undefined ? {} : { refundReceipt: detail.refundReceipt }), ...(market === undefined ? {} : { market }) }),
      ...(detail.receipt === undefined ? {} : { receipt: detail.receipt }),
      ...(detail.refundReceipt === undefined ? {} : { refundReceipt: detail.refundReceipt }),
      cancellable: detail.cancellable,
    };
  }
}
