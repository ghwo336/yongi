import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { ErrandView, SuggestionView } from "@yongi/shared";
import { Api, RouteParams } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { SuggestionsService } from "./suggestions.service";

/** HTTP만. 수락과 거절은 돈이 나가지 않는다 (결제와 전화는 이어지는 확인 카드에서만). */
@Controller()
export class SuggestionsController {
  constructor(@Inject(SuggestionsService) private readonly suggestions: SuggestionsService) {}

  @Api(API_ROUTES.suggestionsList)
  async list(@CurrentUser() user: AuthUser): Promise<{ suggestions: SuggestionView[] }> {
    return { suggestions: await this.suggestions.list(user.userId) };
  }

  @Api(API_ROUTES.suggestionsAccept)
  accept(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.suggestionsAccept) params: { id: string }): Promise<{ errand: ErrandView }> {
    return this.suggestions.accept(user.userId, params.id);
  }

  @Api(API_ROUTES.suggestionsDismiss)
  async dismiss(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.suggestionsDismiss) params: { id: string }): Promise<void> {
    await this.suggestions.dismiss(user.userId, params.id);
  }
}
