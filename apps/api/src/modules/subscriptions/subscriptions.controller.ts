import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { ConfirmCard, SubscriptionView } from "@yongi/shared";
import { Api, RouteBody, RouteParams } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { SubscriptionsService } from "./subscriptions.service";

/** HTTP만. 그만두기는 확인 카드(준비)와 확인 토큰(그만두기) 두 걸음이다: 토큰 없이는 그만두지 못한다. */
@Controller()
export class SubscriptionsController {
  constructor(@Inject(SubscriptionsService) private readonly subscriptions: SubscriptionsService) {}

  @Api(API_ROUTES.subscriptionsCancelPrepare)
  prepare(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.subscriptionsCancelPrepare) params: { id: string }): Promise<{ card: ConfirmCard }> {
    return this.subscriptions.cancelPrepare(user.userId, params.id);
  }

  @Api(API_ROUTES.subscriptionsCancel)
  cancel(
    @CurrentUser() user: AuthUser,
    @RouteParams(API_ROUTES.subscriptionsCancel) params: { id: string },
    @RouteBody(API_ROUTES.subscriptionsCancel) body: { consentToken: string },
  ): Promise<SubscriptionView> {
    return this.subscriptions.cancelConfirmed(user.userId, params.id, body.consentToken);
  }
}
