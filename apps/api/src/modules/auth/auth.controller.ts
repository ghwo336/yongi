import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { MeUser } from "@yongi/shared";
import { Api, RouteBody } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { AuthService } from "./auth.service";

@Controller()
export class AuthController {
  constructor(@Inject(AuthService) private readonly auth: AuthService) {}

  @Api(API_ROUTES.authPouchiSession)
  login(@RouteBody(API_ROUTES.authPouchiSession) body: { kind: "session_handle" | "access_token"; value: string }): Promise<{ sessionToken: string; user: MeUser }> {
    return this.auth.login(body);
  }

  @Api(API_ROUTES.authLogout)
  async logout(@CurrentUser() user: AuthUser): Promise<void> {
    await this.auth.logout(user.sessionId);
  }
}
