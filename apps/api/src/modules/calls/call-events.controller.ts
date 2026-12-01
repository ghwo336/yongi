import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import type { CallEvent } from "@yongi/shared";
import { Api, RouteBody } from "../../common/api.decorator";
import { CallsService } from "./calls.service";

/** 브리지가 보내는 통화 사건 (HMAC 가드는 `@Api`가 route.auth로 붙인다: 서명, 시각, 메서드와 경로까지 묶음). 본문은 `CallEvent[]` 스키마로 파싱한다. */
@Controller()
export class CallEventsController {
  constructor(@Inject(CallsService) private readonly calls: CallsService) {}

  @Api(API_ROUTES.apiCallEvents)
  async events(@RouteBody(API_ROUTES.apiCallEvents) body: CallEvent[]): Promise<void> {
    await this.calls.ingest(body);
  }
}
