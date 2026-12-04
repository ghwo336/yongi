import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { IdentityView } from "@yongi/shared";
import { Api, RouteBody } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { IdentityService } from "./identity.service";

@Controller()
export class IdentityController {
  constructor(@Inject(IdentityService) private readonly identity: IdentityService) {}

  @Api(API_ROUTES.identityStart)
  start(): { url: string } {
    return this.identity.start();
  }

  @Api(API_ROUTES.identityComplete)
  async complete(
    @CurrentUser() user: AuthUser,
    @RouteBody(API_ROUTES.identityComplete) body: { result: Record<string, string> },
  ): Promise<{ identity: IdentityView }> {
    return { identity: await this.identity.complete(user.userId, user.walletAddress, body.result) };
  }
}
