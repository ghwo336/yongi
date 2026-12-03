import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES, parseAokrw } from "@yongi/shared";
import type { PermsPrepareResult, PermsView, ServicePerm, SignStep } from "@yongi/shared";
import { Api, RouteBody, RouteParams } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import { IdempotencyKey, IdempotencyStore } from "../../common/idempotency";
import type { AuthUser } from "../../common/guards/auth-user";
import type { PrepareBody } from "./perms.service";
import { PermsService } from "./perms.service";

type ServiceParams = { serviceId: Parameters<PermsService["get"]>[1] };

/** HTTP만. 고정 경로(global, pause)는 `:serviceId`보다 먼저 선언한다. */
@Controller()
export class PermsController {
  constructor(
    @Inject(PermsService) private readonly perms: PermsService,
    @Inject(IdempotencyStore) private readonly once: IdempotencyStore,
  ) {}

  @Api(API_ROUTES.permsGlobalPrepare)
  globalPrepare(@CurrentUser() user: AuthUser, @RouteBody(API_ROUTES.permsGlobalPrepare) body: { perTxLimit: string }, @IdempotencyKey() key?: string): Promise<SignStep> {
    return this.once.once(user.userId, "perms.global.prepare:" + body.perTxLimit, key, () => this.perms.globalPrepare(user.userId, parseAokrw(body.perTxLimit), key));
  }

  @Api(API_ROUTES.permsGlobalComplete)
  globalComplete(@CurrentUser() user: AuthUser, @IdempotencyKey() key?: string): Promise<{ global: PermsView["global"] }> {
    return this.once.once(user.userId, "perms.global.complete", key, () => this.perms.globalComplete(user.userId));
  }

  @Api(API_ROUTES.permsPausePrepare)
  async pausePrepare(@CurrentUser() user: AuthUser, @RouteBody(API_ROUTES.permsPausePrepare) body: { paused: boolean }, @IdempotencyKey() key?: string): Promise<SignStep> {
    // 서버 상태(서버 멈춤, 통화 끊기)는 매번 적용하고, 서명 지시만 같은 키로 첫 결과를 돌려준다
    await this.perms.applyPauseState(user.userId, body.paused);
    return this.once.once(user.userId, "perms.pause.prepare:" + String(body.paused), key, () => this.perms.pauseSign(user.userId, body.paused, key));
  }

  @Api(API_ROUTES.permsPauseComplete)
  pauseComplete(@CurrentUser() user: AuthUser): Promise<{ paused: PermsView["paused"] }> {
    // 체인을 읽어 맞추는 판정이라 매번 실행한다 (기억한 옛 결과가 그 사이 바뀐 체인 멈춤을 가리지 않게. 두 번 불러도 같다)
    return this.perms.pauseComplete(user.userId);
  }

  @Api(API_ROUTES.permsPauseCancel)
  pauseCancel(@CurrentUser() user: AuthUser): Promise<{ paused: PermsView["paused"] }> {
    return this.perms.pauseCancel(user.userId);
  }

  @Api(API_ROUTES.permsList)
  list(@CurrentUser() user: AuthUser): Promise<PermsView> {
    return this.perms.read(user.userId);
  }

  @Api(API_ROUTES.permsGet)
  get(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.permsGet) params: ServiceParams): Promise<ServicePerm> {
    return this.perms.get(user.userId, params.serviceId);
  }

  @Api(API_ROUTES.permsPrepare)
  prepare(
    @CurrentUser() user: AuthUser,
    @RouteParams(API_ROUTES.permsPrepare) params: ServiceParams,
    @RouteBody(API_ROUTES.permsPrepare) body: PrepareBody,
    @IdempotencyKey() key?: string,
  ): Promise<PermsPrepareResult> {
    return this.once.once(user.userId, "perms.prepare." + params.serviceId + ":" + JSON.stringify(body), key, () => this.perms.prepare(user.userId, params.serviceId, body, key));
  }

  @Api(API_ROUTES.permsComplete)
  complete(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.permsComplete) params: ServiceParams, @IdempotencyKey() key?: string): Promise<{ perm: ServicePerm }> {
    return this.once.once(user.userId, "perms.complete." + params.serviceId, key, () => this.perms.complete(user.userId, params.serviceId));
  }
}
