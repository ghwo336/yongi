import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { ConfirmCard, ConfirmResponse, ErrandView, OptionDetail } from "@yongi/shared";
import { Api, RouteBody, RouteParams } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { ErrandActionsService } from "./errand-actions.service";

/** HTTP만: 검증, 권한, 서비스 호출, 응답. 순서는 서비스가 정한다. */
@Controller()
export class ErrandActionsController {
  constructor(@Inject(ErrandActionsService) private readonly actions: ErrandActionsService) {}

  @Api(API_ROUTES.errandsConfirm)
  confirm(
    @CurrentUser() user: AuthUser,
    @RouteParams(API_ROUTES.errandsConfirm) params: { id: string },
    @RouteBody(API_ROUTES.errandsConfirm) body: { consentToken: string },
  ): Promise<ConfirmResponse> {
    return this.actions.confirm(user.userId, params.id, body);
  }

  @Api(API_ROUTES.errandsConfirmComplete)
  complete(
    @CurrentUser() user: AuthUser,
    @RouteParams(API_ROUTES.errandsConfirmComplete) params: { id: string },
    @RouteBody(API_ROUTES.errandsConfirmComplete) body: { result: { resultHandle?: string; txHash?: string } },
  ): Promise<{ errand: ErrandView }> {
    return this.actions.complete(user.userId, params.id, body);
  }

  @Api(API_ROUTES.errandsDecline)
  decline(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.errandsDecline) params: { id: string }): Promise<{ errand: ErrandView }> {
    return this.actions.decline(user.userId, params.id);
  }

  @Api(API_ROUTES.errandsCancelPrepare)
  cancelPrepare(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.errandsCancelPrepare) params: { id: string }): Promise<{ card: ConfirmCard }> {
    return this.actions.cancelPrepare(user.userId, params.id);
  }

  @Api(API_ROUTES.errandsCancel)
  cancel(
    @CurrentUser() user: AuthUser,
    @RouteParams(API_ROUTES.errandsCancel) params: { id: string },
    @RouteBody(API_ROUTES.errandsCancel) body: { consentToken: string },
  ): Promise<{ errand: ErrandView }> {
    return this.actions.cancel(user.userId, params.id, body);
  }

  @Api(API_ROUTES.errandsAnswer)
  answer(
    @CurrentUser() user: AuthUser,
    @RouteParams(API_ROUTES.errandsAnswer) params: { id: string },
    @RouteBody(API_ROUTES.errandsAnswer) body: { optionId: string; questionId?: string; seatClass?: string } | { text: string },
  ): Promise<{ errand: ErrandView }> {
    return this.actions.answer(user.userId, params.id, body);
  }

  @Api(API_ROUTES.errandsOptionDetail)
  optionDetail(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.errandsOptionDetail) params: { id: string; optionId: string }): Promise<OptionDetail> {
    return this.actions.optionDetail(user.userId, params.id, params.optionId);
  }

  @Api(API_ROUTES.errandsOrderOptions)
  orderOptions(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.errandsOrderOptions) params: { id: string }): Promise<OptionDetail> {
    return this.actions.orderOptionDetail(user.userId, params.id);
  }

  @Api(API_ROUTES.errandsOrderOptionsSet)
  setOrderOptions(
    @CurrentUser() user: AuthUser,
    @RouteParams(API_ROUTES.errandsOrderOptionsSet) params: { id: string },
    @RouteBody(API_ROUTES.errandsOrderOptionsSet) body: { optionIds: string[] },
  ): Promise<{ card: ConfirmCard }> {
    return this.actions.reviseOrder(user.userId, params.id, body.optionIds);
  }

  @Api(API_ROUTES.errandsResume)
  resume(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.errandsResume) params: { id: string }): Promise<{ next: "new_card"; card: ConfirmCard }> {
    return this.actions.resume(user.userId, params.id);
  }

  @Api(API_ROUTES.errandsRate)
  async rate(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.errandsRate) params: { id: string }, @RouteBody(API_ROUTES.errandsRate) body: { face: 1 | 2 | 3 }): Promise<void> {
    await this.actions.rate(user.userId, params.id, body.face);
  }
}
