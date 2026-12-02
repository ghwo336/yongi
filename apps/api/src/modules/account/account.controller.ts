import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { SignStep } from "@yongi/shared";
import { Api } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { AccountService } from "./account.service";

/** HTTP만 (account.md 경로). */
@Controller()
export class AccountController {
  constructor(@Inject(AccountService) private readonly account: AccountService) {}

  @Api(API_ROUTES.meDeletePrepare)
  prepare(@CurrentUser() user: AuthUser): Promise<SignStep> {
    return this.account.prepareDelete(user.userId);
  }

  @Api(API_ROUTES.meDelete)
  async remove(@CurrentUser() user: AuthUser): Promise<void> {
    await this.account.deleteAccount(user.userId);
  }
}
