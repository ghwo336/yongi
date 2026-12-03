import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { SignStep } from "@yongi/shared";
import { Api } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import { IdempotencyKey, IdempotencyStore } from "../../common/idempotency";
import type { AuthUser } from "../../common/guards/auth-user";
import { AccountService } from "./account.service";

/** HTTP만 (account.md 경로). */
@Controller()
export class AccountController {
  constructor(
    @Inject(AccountService) private readonly account: AccountService,
    @Inject(IdempotencyStore) private readonly once: IdempotencyStore,
  ) {}

  @Api(API_ROUTES.meDeletePrepare)
  prepare(@CurrentUser() user: AuthUser, @IdempotencyKey() key?: string): Promise<SignStep> {
    return this.once.once(user.userId, "account.delete.prepare", key, () => this.account.prepareDelete(user.userId, key));
  }

  @Api(API_ROUTES.meDelete)
  async remove(@CurrentUser() user: AuthUser, @IdempotencyKey() key?: string): Promise<void> {
    // 이 요청이 끝나면 세션이 모두 거두어져, 응답을 잃은 앱의 같은 키 재요청은 세션 가드에서 막힌다 (AUTH_REQUIRED): 앱이 그것을 첫 요청의 성공으로 읽는다
    await this.once.once(user.userId, "account.delete", key, () => this.account.deleteAccount(user.userId));
  }
}
