import { Inject, Injectable } from "@nestjs/common";
import type { MockPort } from "@yongi/connectors";
import { AppError, MockSwitchesSchema } from "@yongi/shared";
import type { MockServiceId, MockSwitches } from "@yongi/shared";
import { ChainReader } from "../chain/chain-reader";
import { JobsService } from "../jobs/jobs.service";
import { MocksRepository } from "./mocks.repository";

/** 스위치 행이 없을 때의 값: 켜짐, 거절과 매진 없음, 가격 그대로 (위키가 기본값을 정하지 않아 고른 값이다, 보고 대상). */
export const DEFAULT_SWITCHES: MockSwitches = { enabled: true, rejectRate: 0, soldOutRate: 0, priceChanged: false };

/**
 * mocks: 목 서비스: 스위치, 진행 상태, 목 가게 환불 서명 (테스트넷 전용)
 * `MockPort`(목 연결의 `ctx.mock`)를 Postgres로 구현한다: 스위치는 `mock_switches`, 진행 상태는 `mock_orders`에 둔다
 * (api와 작업자가 다른 프로세스라 연결 패키지 메모리에 두지 않는다, interface.md).
 * 아직 없는 것: `refund`(목 가게 키로 ErrandRouter 환불, 아래), `mock.progress` 작업, 메인넷 설정 거부, 스위치 쓰기 경로(admin 모듈이 부른다).
 */
@Injectable()
export class MocksService implements MockPort {
  constructor(
    @Inject(ChainReader) protected readonly chain: ChainReader,
    @Inject(JobsService) protected readonly jobs: JobsService,
    @Inject(MocksRepository) private readonly repo: MocksRepository,
  ) {}

  /** 저장된 스위치 (없거나 저장소 값이 모양에 안 맞으면 기본값: 저장소 값도 믿지 않는다). */
  async switches(serviceId: MockServiceId): Promise<MockSwitches> {
    const parsed = MockSwitchesSchema.safeParse(await this.repo.findSwitches(serviceId));
    return parsed.success ? parsed.data : DEFAULT_SWITCHES;
  }

  /** 스위치를 바꾼다 (일부만 줘도 된다). 다음 요청부터 적용된다. admin 모듈이 부른다. */
  async setSwitches(serviceId: MockServiceId, patch: Partial<MockSwitches>): Promise<MockSwitches> {
    const next = MockSwitchesSchema.parse({ ...(await this.switches(serviceId)), ...patch });
    await this.repo.saveSwitches(serviceId, next);
    return next;
  }

  readonly state = {
    get: (serviceId: MockServiceId, errandRef: string): Promise<unknown> => this.repo.findState(serviceId, errandRef),
    put: (serviceId: MockServiceId, errandRef: string, value: unknown): Promise<void> => this.repo.saveState(serviceId, errandRef, value),
  };

  /**
   * 목 가게 환불은 목 가게 키(`seed/.keys/services.json`)로 ErrandRouter `refund()`를 서명해 보내는 일이라 서버 코드가 서명하지 않는다는 규칙(R2)과
   * 맞닿아 있고 아직 연결되지 않았다 (mocks.md "책임", 보고 대상). 돈이 간 척하지 않고 던진다: 연결의 cancel은 환불이 안 가면 취소로 처리하지 않는다.
   */
  refund(_serviceId: MockServiceId, _errandRef: string): Promise<void> {
    return Promise.reject(new AppError("SERVICE_UNAVAILABLE", "목 가게 환불은 아직 연결되지 않았다"));
  }
}
