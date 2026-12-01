import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { AgentView, SignStep, WakeStepId } from "@yongi/shared";
import { Api, RouteBody } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { AgentsService } from "./agents.service";

@Controller()
export class AgentsController {
  constructor(@Inject(AgentsService) private readonly agents: AgentsService) {}

  @Api(API_ROUTES.agentWakePrepare)
  prepare(@CurrentUser() user: AuthUser, @RouteBody(API_ROUTES.agentWakePrepare) body: { step?: WakeStepId }): Promise<SignStep> {
    return this.agents.prepareWake(user.userId, body.step);
  }

  @Api(API_ROUTES.agentWakeComplete)
  async complete(@CurrentUser() user: AuthUser, @RouteBody(API_ROUTES.agentWakeComplete) _body: unknown): Promise<{ agent: AgentView }> {
    return { agent: await this.agents.completeWake(user.userId) };
  }
}
