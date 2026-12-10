import { Controller, Inject, UploadedFile, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { API_ROUTES, AppError, parseAokrw } from "@yongi/shared";
import type { DealView, ListingView, PhotoRef, Reputation, WantView } from "@yongi/shared";
import { Api, RouteBody, RouteParams } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { MAX_PHOTO_BYTES } from "./photo-image";
import { MarketService } from "./market.service";

type Id = { id: string };

@Controller()
export class MarketController {
  constructor(@Inject(MarketService) private readonly market: MarketService) {}

  /** multipart `file`. 크기 제한은 여기서(10MB), 종류 검사와 위치 정보 지우기는 서비스에서. */
  @Api(API_ROUTES.marketPhotos)
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: MAX_PHOTO_BYTES, files: 1 } }))
  async photo(@CurrentUser() user: AuthUser, @UploadedFile() file: { buffer: Buffer } | undefined): Promise<PhotoRef> {
    if (file === undefined) throw new AppError("MARKET_PHOTO_INVALID", "파일이 없다");
    return await this.market.uploadPhoto(user.userId, file.buffer);
  }

  @Api(API_ROUTES.marketListingGet)
  getListing(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.marketListingGet) p: Id): Promise<ListingView> {
    return this.market.getListing(user.userId, p.id);
  }

  @Api(API_ROUTES.marketListingPatch)
  patchListing(
    @CurrentUser() user: AuthUser,
    @RouteParams(API_ROUTES.marketListingPatch) p: Id,
    @RouteBody(API_ROUTES.marketListingPatch) b: { title?: string; body?: string; priceShown?: string; floor?: string; area?: string; slots?: string[]; photoIds?: string[] },
  ): Promise<ListingView> {
    return this.market.patchListing(user.userId, p.id, {
      ...(b.title === undefined ? {} : { title: b.title }),
      ...(b.body === undefined ? {} : { body: b.body }),
      ...(b.priceShown === undefined ? {} : { priceShown: parseAokrw(b.priceShown) }),
      ...(b.floor === undefined ? {} : { floor: parseAokrw(b.floor) }),
      ...(b.area === undefined ? {} : { area: b.area }),
      ...(b.slots === undefined ? {} : { slots: b.slots }),
      ...(b.photoIds === undefined ? {} : { photoIds: b.photoIds }),
    });
  }

  @Api(API_ROUTES.marketListingWithdraw)
  async withdrawListing(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.marketListingWithdraw) p: Id): Promise<void> {
    await this.market.withdrawListing(user.userId, p.id);
  }

  @Api(API_ROUTES.marketWantWithdraw)
  async withdrawWant(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.marketWantWithdraw) p: Id): Promise<void> {
    await this.market.withdrawWant(user.userId, p.id);
  }

  @Api(API_ROUTES.marketMine)
  mine(@CurrentUser() user: AuthUser): Promise<{ listings: ListingView[]; wants: WantView[]; deals: DealView[] }> {
    return this.market.mine(user.userId);
  }

  @Api(API_ROUTES.marketDealGet)
  getDeal(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.marketDealGet) p: Id): Promise<DealView> {
    return this.market.getDeal(user.userId, p.id);
  }

  @Api(API_ROUTES.marketDealHanded)
  handed(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.marketDealHanded) p: Id): Promise<DealView> {
    return this.market.handed(user.userId, p.id);
  }

  @Api(API_ROUTES.marketDealReceived)
  received(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.marketDealReceived) p: Id): Promise<DealView> {
    return this.market.received(user.userId, p.id);
  }

  @Api(API_ROUTES.marketDealNotReceived)
  notReceived(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.marketDealNotReceived) p: Id): Promise<DealView> {
    return this.market.notReceived(user.userId, p.id);
  }

  @Api(API_ROUTES.marketDealNotMet)
  notMet(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.marketDealNotMet) p: Id, @RouteBody(API_ROUTES.marketDealNotMet) b: { choice: "reschedule" | "cancel"; round: number }): Promise<DealView> {
    return this.market.notMet(user.userId, p.id, b.choice, b.round);
  }

  @Api(API_ROUTES.marketDealDispute)
  dispute(
    @CurrentUser() user: AuthUser,
    @RouteParams(API_ROUTES.marketDealDispute) p: Id,
    @RouteBody(API_ROUTES.marketDealDispute) b: { reason: "not_as_described" | "broken" | "missing_parts" | "other"; note?: string; photoIds?: string[] },
  ): Promise<DealView> {
    return this.market.dispute(user.userId, p.id, b);
  }

  @Api(API_ROUTES.marketDealRate)
  async rate(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.marketDealRate) p: Id, @RouteBody(API_ROUTES.marketDealRate) b: { stars: 1 | 2 | 3 | 4 | 5 }): Promise<void> {
    await this.market.rate(user.userId, p.id, b.stars);
  }

  @Api(API_ROUTES.marketReputation)
  reputation(@CurrentUser() user: AuthUser): Promise<Reputation> {
    return this.market.myReputation(user.userId);
  }
}
