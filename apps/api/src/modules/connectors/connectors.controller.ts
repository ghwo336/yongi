import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { ConnectionView, ServiceView } from "@yongi/shared";
import { Api, RouteBody, RouteParams } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { ConnectionsService } from "./connections.service";

/** HTTP만. 서비스 목록, 연결 목록, 구글 연결 교환, 연결 끊기. */
@Controller()
export class ConnectorsController {
  constructor(@Inject(ConnectionsService) private readonly connections: ConnectionsService) {}

  @Api(API_ROUTES.servicesList)
  async services(@CurrentUser() user: AuthUser): Promise<{ services: ServiceView[] }> {
    return { services: await this.connections.services(user.userId) };
  }

  @Api(API_ROUTES.connectionsList)
  async list(@CurrentUser() user: AuthUser): Promise<{ connections: ConnectionView[] }> {
    return { connections: await this.connections.list(user.userId) };
  }

  @Api(API_ROUTES.connectionsGoogleExchange)
  exchange(
    @CurrentUser() user: AuthUser,
    @RouteBody(API_ROUTES.connectionsGoogleExchange) body: { code: string; codeVerifier: string; redirectUri: string },
  ): Promise<{ connection: ConnectionView }> {
    return this.connections.exchangeGoogle(user.userId, body);
  }

  @Api(API_ROUTES.connectionsDelete)
  async disconnect(@CurrentUser() user: AuthUser, @RouteParams(API_ROUTES.connectionsDelete) params: { id: string }): Promise<void> {
    await this.connections.disconnect(user.userId, params.id);
  }
}
