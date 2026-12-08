import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { WriteConfirmResponse } from "@yongi/shared";
import { Api, RouteBody, RouteParams } from "../../common/api.decorator";
import { CurrentUser } from "../../common/guards/auth-user";
import { IdempotencyKey, IdempotencyStore } from "../../common/idempotency";
import type { AuthUser } from "../../common/guards/auth-user";
import { WritesService } from "./writes.service";

/** HTTP만. 쓰기 확인과 거절 (tool-grades.md). 확인은 보낼 내용을 받지 않는다. */
@Controller()
export class WritesController {
  constructor(
    @Inject(WritesService) private readonly writes: WritesService,
    @Inject(IdempotencyStore) private readonly once: IdempotencyStore,
  ) {}

  @Api(API_ROUTES.writesConfirm)
  confirm(
    @CurrentUser() user: AuthUser,
    @RouteParams(API_ROUTES.writesConfirm) params: { writeId: string },
    @RouteBody(API_ROUTES.writesConfirm) body: { consentToken: string },
    @IdempotencyKey() key?: string,
  ): Promise<WriteConfirmResponse> {
    // 응답을 못 받아 같은 키로 다시 물으면 첫 응답(새 토큰이 든 결과)을 그대로 돌려준다. 새 실행이 아니다
    return this.once.once(user.userId, "writes.confirm:" + params.writeId + ":" + body.consentToken, key, () => this.writes.confirm(user.userId, params.writeId, body.consentToken));
  }

  @Api(API_ROUTES.writesDecline)
  async decline(
    @CurrentUser() user: AuthUser,
    @RouteParams(API_ROUTES.writesDecline) params: { writeId: string },
    @RouteBody(API_ROUTES.writesDecline) body: { reason?: "edit" },
  ): Promise<void> {
    await this.writes.decline(user.userId, params.writeId, body.reason);
  }
}
