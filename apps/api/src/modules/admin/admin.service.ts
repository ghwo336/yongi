import { Inject, Injectable } from "@nestjs/common";
import type { AdminNumber, MockServiceId, MockSwitches } from "@yongi/shared";
import { uuidv7 } from "../../common/ids";
import { CallsService } from "../calls/calls.service";
import { MocksService } from "../mocks/mocks.service";
import { MarketService } from "../market/market.service";
import { AdminRepository } from "./admin.repository";

/** 운영자 행동의 주체 이름 (운영자 키 하나라 사람 구분은 없다). */
const ACTOR = "admin";

/**
 * admin: 운영자: 번호 목록, 목 서비스 스위치. 번호 목록 변경은 모두 audit_log에 남긴다 (번호 원문은 기록에도 넣지 않고 끝 4자리와 이름만).
 */
@Injectable()
export class AdminService {
  constructor(
    @Inject(CallsService) protected readonly calls: CallsService,
    @Inject(MocksService) protected readonly mocks: MocksService,
    @Inject(MarketService) protected readonly market: MarketService,
    @Inject(AdminRepository) private readonly repo: AdminRepository,
  ) {}

  listNumbers(): Promise<AdminNumber[]> {
    return this.calls.listNumbers();
  }

  async addNumber(input: { label: string; e164: string; purpose: AdminNumber["purpose"]; placeRef?: string }): Promise<AdminNumber> {
    const created = await this.calls.createNumber(input, ACTOR);
    await this.repo.insertAudit({ id: uuidv7(), actor: ACTOR, action: "number.add", target: created.id, detailJson: { label: created.label, last4: created.last4, purpose: created.purpose, placeRef: created.placeRef ?? null } });
    return created;
  }

  /**
   * 중고 분쟁 판정: 방향만 (판매자에게 정산 또는 구매자에게 환불). 운영자 키로 에스크로 resolve.
   * 시도, 성공, 실패를 모두 audit_log에 남긴다 (실패해도 누가 무엇을 시도했는지 남는다).
   */
  async resolveMarketDeal(dealId: string, toSeller: boolean, note: string): Promise<void> {
    await this.repo.insertAudit({ id: uuidv7(), actor: ACTOR, action: "market.resolve.attempt", target: dealId, detailJson: { toSeller, note } });
    try {
      await this.market.resolve(dealId, toSeller, ACTOR);
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : "UNKNOWN";
      await this.repo.insertAudit({ id: uuidv7(), actor: ACTOR, action: "market.resolve.failed", target: dealId, detailJson: { toSeller, note, code } });
      throw error;
    }
    await this.repo.insertAudit({ id: uuidv7(), actor: ACTOR, action: "market.resolve", target: dealId, detailJson: { toSeller, note } });
  }

  /**
   * 열기 결과를 알 수 없어 멈춘 거래를 다시 열어 본다 (체인에 아직 없음을 확인한 뒤에만). 시도, 성공, 실패를 audit_log에 남긴다.
   * 에스크로에는 같은 errandRef로 한 번만 열 수 있어 (컨트랙트가 막는다), 이미 올라갔다면 체인을 읽어 맞추기만 한다.
   */
  async forceOpenMarketDeal(dealId: string, note: string): Promise<void> {
    await this.repo.insertAudit({ id: uuidv7(), actor: ACTOR, action: "market.force_open.attempt", target: dealId, detailJson: { note } });
    try {
      await this.market.forceOpen(dealId);
    } catch (error) {
      const code = typeof error === "object" && error !== null && "code" in error ? String((error as { code: unknown }).code) : "UNKNOWN";
      await this.repo.insertAudit({ id: uuidv7(), actor: ACTOR, action: "market.force_open.failed", target: dealId, detailJson: { note, code } });
      throw error;
    }
    await this.repo.insertAudit({ id: uuidv7(), actor: ACTOR, action: "market.force_open", target: dealId, detailJson: { note } });
  }

  async patchNumber(id: string, patch: { active?: boolean; label?: string; placeRef?: string | null }): Promise<AdminNumber> {
    const updated = await this.calls.patchNumber(id, patch);
    await this.repo.insertAudit({ id: uuidv7(), actor: ACTOR, action: "number.patch", target: id, detailJson: { ...patch } });
    return updated;
  }

  /** 목 서비스 스위치 바꾸기 (일부만 줘도 된다, 다음 요청부터 적용). 바꾼 칸을 audit_log에 남긴다. */
  async setMockSwitches(serviceId: MockServiceId, patch: Partial<MockSwitches>): Promise<MockSwitches> {
    const switches = await this.mocks.setSwitches(serviceId, patch);
    await this.repo.insertAudit({ id: uuidv7(), actor: ACTOR, action: "mock.switches", target: serviceId, detailJson: { ...patch } });
    return switches;
  }
}
