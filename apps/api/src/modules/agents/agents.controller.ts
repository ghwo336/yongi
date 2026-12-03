import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { AgentView, SignStep, WakeStepId } from "@yongi/shared";
import { Api, RouteBody } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import { IdempotencyKey, IdempotencyStore } from "../../common/idempotency";
import type { AuthUser } from "../../common/guards/auth-user";
import { AgentsService } from "./agents.service";

@Controller()
export class AgentsController {
  constructor(
    @Inject(AgentsService) private readonly agents: AgentsService,
    @Inject(IdempotencyStore) private readonly once: IdempotencyStore,
  ) {}

  @Api(API_ROUTES.agentWakePrepare)
  prepare(@CurrentUser() user: AuthUser, @RouteBody(API_ROUTES.agentWakePrepare) body: { step?: WakeStepId }, @IdempotencyKey() key?: string): Promise<SignStep> {
    // 같은 키로 다시 물으면 첫 서명 지시 (단계마다 서명 요청 키가 이미 하나라 새 요청이 생기지 않는다)
    return this.once.once(user.userId, "agent.wake.prepare:" + (body.step ?? ""), key, () => this.agents.prepareWake(user.userId, body.step));
  }

  @Api(API_ROUTES.agentWakeComplete)
  async complete(@CurrentUser() user: AuthUser, @RouteBody(API_ROUTES.agentWakeComplete) _body: unknown, @IdempotencyKey() key?: string): Promise<{ agent: AgentView }> {
    return this.once.once(user.userId, "agent.wake.complete", key, async () => ({ agent: await this.agents.completeWake(user.userId) }));
  }
}
