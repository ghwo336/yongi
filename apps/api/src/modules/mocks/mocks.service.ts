import { Inject, Injectable, Logger } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import type { MockPort } from "@yongi/connectors";
import { AppError, errandRefToBytes32, getChainConfig, MockSwitchesSchema } from "@yongi/shared";
import type { Hex } from "viem";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import type { MockServiceId, MockSwitches } from "@yongi/shared";
import { ChainReader } from "../chain/chain-reader";
import { JobsService } from "../jobs/jobs.service";
import { MocksRepository } from "./mocks.repository";
import { MOCK_REFUND_SENDER } from "./refund-sender";
import type { MockRefundSender } from "./refund-sender";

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
  private readonly logger = new Logger("Mocks");

  constructor(
    @Inject(ChainReader) protected readonly chain: ChainReader,
    @Inject(JobsService) protected readonly jobs: JobsService,
    @Inject(MocksRepository) private readonly repo: MocksRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(MOCK_REFUND_SENDER) private readonly sender: MockRefundSender,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  /** 목 진행이 한 단계 넘어갔다고 알린다 (errand-actions가 `mock.progressed`를 받아 연결의 status를 다시 읽는다). 값은 심부름 id뿐이다. */
  async progressed(errandId: string): Promise<void> {
    await this.events.emitAsync("mock.progressed", { errandId });
  }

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
   * 목 가게 환불 (mock-services.md): 그 결제의 payee인 목 가게 EOA가 ErrandRouter `refund(errandRef)`를 같은 금액으로 보낸다.
   * 돈은 컨트랙트가 원래 결제한 지갑으로만 보낸다 (이 코드는 받는 곳을 정하지 않는다). 키가 없으면 설정 없음 오류로 거절하고, 테스트넷이 아니면 거절한다.
   * 같은 errandRef의 두 번째 환불은 체인이 이미 환불됨이라 보내지 않고 NotPaid처럼 거절한다 (INTERNAL + 운영 알림).
   * 환불 확인은 indexer가 `ErrandRefunded` 로그로 한다.
   */
  async refund(serviceId: MockServiceId, errandRef: string): Promise<void> {
    if (getChainConfig().profile !== "testnet") throw new AppError("INTERNAL", "목 가게 환불은 테스트넷에서만 한다");
    const key = this.config.mockShopKeys?.[serviceId];
    if (key === undefined) throw new AppError("INTERNAL", "설정 없음: MOCK_SHOP_KEYS에 " + serviceId + " 키가 없다 (apps/api/.env.example)");
    const ref = errandRefToBytes32(errandRef);
    const payment = await this.chain.router.payment(ref);
    // 두 번째 환불은 NotPaid처럼 거절한다 (mocks.md): 조용히 성공으로 치지 않고 운영 알림
    if (payment.status === "refunded") {
      this.logger.error("운영 알림: 이미 환불된 결제에 환불 요청 (심부름 " + errandRef + ", " + serviceId + ")");
      throw new AppError("INTERNAL", "이미 환불된 결제다");
    }
    if (payment.status !== "paid") throw new AppError("INTERNAL", "환불할 결제가 체인에 없다");
    // 이 서비스의 목 가게가 받은 결제인지 (다른 서비스 가게가 환불하지 못한다)
    if (this.sender.addressOf(key as Hex).toLowerCase() !== payment.payee.toLowerCase()) throw new AppError("INTERNAL", "이 결제를 받은 목 가게가 아니다");
    await this.sender.refund(key as Hex, this.chain.routerAddress(), ref, payment.amount);
  }
}
