import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import { Api, RouteBody, RouteParams } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { CallsService } from "./calls.service";

/** HTTP만: 검증, 권한(내 통화인지는 서비스가 본다), 서비스 호출. */
@Controller()
export class CallsController {
  constructor(@Inject(CallsService) private readonly calls: CallsService) {}

  @Api(API_ROUTES.callsInterject)
  async interject(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.callsInterject) params: { callRef: string }, @RouteBody(API_ROUTES.callsInterject) body: { text: string; clientMessageId: string }): Promise<void> {
    await this.calls.interject(user.userId, params.callRef, body);
  }

  @Api(API_ROUTES.callsHangup)
  async hangup(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.callsHangup) params: { callRef: string }): Promise<void> {
    await this.calls.hangup(user.userId, params.callRef);
  }

  @Api(API_ROUTES.callsHandoff)
  handoff(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.callsHandoff) params: { callRef: string }): Promise<{ status: "handoff" }> {
    return this.calls.handoff(user.userId, params.callRef);
  }
}
