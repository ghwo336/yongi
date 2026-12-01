import { Controller, Inject } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import { Api } from "../../common/api.decorator";
import { HealthService } from "./health.service";
import type { DeepHealth } from "./health.service";

@Controller()
export class HealthController {
  constructor(@Inject(HealthService) private readonly health: HealthService) {}

  /** 인증 없음. `{ ok }`만. */
  @Api(API_ROUTES.health)
  get(): { ok: boolean } {
    return { ok: true };
  }

  /** 운영자 가드. DB, RPC 마지막 블록 시각, 브리지 핑, 큐 밀림 수. */
  @Api(API_ROUTES.healthDeep)
  deep(): Promise<DeepHealth> {
    return this.health.deep();
  }
}
