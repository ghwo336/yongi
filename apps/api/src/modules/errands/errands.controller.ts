import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { ErrandView, Receipt, TranscriptLine } from "@yongi/shared";
import { Api, RouteParams, RouteQuery } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { CardsService } from "../cards/cards.service";
import { ErrandsService } from "./errands.service";

/** HTTP만: 검증, 권한, 서비스 호출, 응답. 화면 글은 cards가 만든다. */
@Controller()
export class ErrandsController {
  constructor(
    @Inject(ErrandsService) private readonly errands: ErrandsService,
    @Inject(CardsService) private readonly cards: CardsService,
  ) {}

  @Api(API_ROUTES.errandsList)
  async list(
    @CurrentUser() user: AuthUser,
    @RouteQuery(API_ROUTES.errandsList) query: { tab?: "all" | "running" | "done" | "failed"; cursor?: string },
  ): Promise<{ errands: ErrandView[]; nextCursor?: string }> {
    const page = await this.errands.list(user.userId, query);
    return { errands: page.errands.map((e) => this.cards.view(e)), ...(page.nextCursor === undefined ? {} : { nextCursor: page.nextCursor }) };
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
    return {
      errand: this.cards.view(detail.errand, { detail: true, events: detail.events, ...(detail.refundReceipt === undefined ? {} : { refundReceipt: detail.refundReceipt }) }),
      ...(detail.receipt === undefined ? {} : { receipt: detail.receipt }),
      ...(detail.refundReceipt === undefined ? {} : { refundReceipt: detail.refundReceipt }),
      cancellable: detail.cancellable,
    };
  }
}
