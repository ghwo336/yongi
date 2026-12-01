import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { NotifySettings } from "@yongi/shared";
import { Api, RouteBody } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import type { AuthUser } from "../../common/guards/auth-user";
import { NotificationsService } from "./notifications.service";

@Controller()
export class NotificationsController {
  constructor(@Inject(NotificationsService) private readonly notifications: NotificationsService) {}

  @Api(API_ROUTES.pushToken)
  async registerToken(@CurrentUser() user: AuthUser, @RouteBody(API_ROUTES.pushToken) body: { token: string; platform: "ios" | "android" }): Promise<void> {
    await this.notifications.registerToken(user.userId, body.token, body.platform);
  }

  @Api(API_ROUTES.notificationsGet)
  get(@CurrentUser() user: AuthUser): Promise<NotifySettings> {
    return this.notifications.getSettings(user.userId);
  }

  @Api(API_ROUTES.notificationsPatch)
  patch(@CurrentUser() user: AuthUser, @RouteBody(API_ROUTES.notificationsPatch) body: Partial<NotifySettings>): Promise<NotifySettings> {
    return this.notifications.updateSettings(user.userId, body);
  }
}
