import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { AgentView, IdentityView, MeUser } from "@yongi/shared";
import { Api, RouteBody } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { UsersService } from "./users.service";
import type { PatchMeInput } from "./users.service";

@Controller()
export class UsersController {
  constructor(@Inject(UsersService) private readonly users: UsersService) {}

  @Api(API_ROUTES.meGet)
  get(@CurrentUser() user: AuthUser): Promise<{ user: MeUser; agent: AgentView; identity: IdentityView }> {
    return this.users.getMe(user.userId);
  }

  @Api(API_ROUTES.mePatch)
  async patch(@CurrentUser() user: AuthUser, @RouteBody(API_ROUTES.mePatch) body: PatchMeInput): Promise<{ user: MeUser }> {
    return { user: await this.users.patchMe(user.userId, body) };
  }
}
