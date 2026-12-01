import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES, parseAokrw } from "@yongi/shared";
import type { PermsPrepareResult, PermsView, ServicePerm, SignStep } from "@yongi/shared";
import { Api, RouteBody, RouteParams } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import type { PrepareBody } from "./perms.service";
import { PermsService } from "./perms.service";

type ServiceParams = { serviceId: Parameters<PermsService["get"]>[1] };

/** HTTP만. 고정 경로(global, pause)는 `:serviceId`보다 먼저 선언한다. */
@Controller()
export class PermsController {
  constructor(@Inject(PermsService) private readonly perms: PermsService) {}

  @Api(API_ROUTES.permsGlobalPrepare)
  globalPrepare(@CurrentUser() user: AuthUser, @RouteBody(API_ROUTES.permsGlobalPrepare) body: { perTxLimit: string }): Promise<SignStep> {
    return this.perms.globalPrepare(user.userId, parseAokrw(body.perTxLimit));
  }

  @Api(API_ROUTES.permsGlobalComplete)
  globalComplete(@CurrentUser() user: AuthUser): Promise<{ global: PermsView["global"] }> {
    return this.perms.globalComplete(user.userId);
  }

  @Api(API_ROUTES.permsPausePrepare)
  pausePrepare(@CurrentUser() user: AuthUser, @RouteBody(API_ROUTES.permsPausePrepare) body: { paused: boolean }): Promise<SignStep> {
    return this.perms.pausePrepare(user.userId, body.paused);
  }

  @Api(API_ROUTES.permsPauseComplete)
  pauseComplete(@CurrentUser() user: AuthUser): Promise<{ paused: PermsView["paused"] }> {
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
  ): Promise<PermsPrepareResult> {
    return this.perms.prepare(user.userId, params.serviceId, body);
  }

  @Api(API_ROUTES.permsComplete)
  complete(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.permsComplete) params: ServiceParams): Promise<{ perm: ServicePerm }> {
    return this.perms.complete(user.userId, params.serviceId);
  }
}
