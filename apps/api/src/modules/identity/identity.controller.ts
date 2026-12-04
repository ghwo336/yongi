import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { IdentityCompleteResponse, IdentityRequestBody, IdentityRequestResponse, IdentitySigninBody, IdentityStartResponse } from "@yongi/shared";
import { Api, RouteBody } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { IdentityService } from "./identity.service";

@Controller()
export class IdentityController {
  constructor(@Inject(IdentityService) private readonly identity: IdentityService) {}

  @Api(API_ROUTES.identityStart)
  start(@CurrentUser() user: AuthUser): Promise<IdentityStartResponse> {
    return this.identity.start(user.walletAddress);
  }

  @Api(API_ROUTES.identitySignin)
  async signin(@CurrentUser() user: AuthUser, @RouteBody(API_ROUTES.identitySignin) body: IdentitySigninBody): Promise<void> {
    await this.identity.signin(user.userId, user.walletAddress, body.message, body.signature);
  }

  @Api(API_ROUTES.identityRequest)
  request(@CurrentUser() user: AuthUser, @RouteBody(API_ROUTES.identityRequest) body: IdentityRequestBody): Promise<IdentityRequestResponse> {
    return this.identity.request(user.userId, body);
  }

  @Api(API_ROUTES.identityComplete)
  complete(@CurrentUser() user: AuthUser): Promise<IdentityCompleteResponse> {
    return this.identity.complete(user.userId);
  }
}
