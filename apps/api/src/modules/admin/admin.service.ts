import { Inject, Injectable } from "@nestjs/common";
import type { AdminNumber } from "@yongi/shared";
import { uuidv7 } from "../../common/ids";
import { CallsService } from "../calls/calls.service";
import { MocksService } from "../mocks/mocks.service";
import { MarketService } from "../market/market.service";
import { AdminRepository } from "./admin.repository";

/** 운영자 행동의 주체 이름 (운영자 키 하나라 사람 구분은 없다). */
const ACTOR = "admin";

/**
 * admin: 운영자: 번호 목록, 목 서비스 스위치. 번호 목록 변경은 모두 audit_log에 남긴다 (번호 원문은 기록에도 넣지 않고 끝 4자리와 이름만).
 * 아직 없는 것: 목 서비스 스위치 경로.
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

  async patchNumber(id: string, patch: { active?: boolean; label?: string; placeRef?: string | null }): Promise<AdminNumber> {
    const updated = await this.calls.patchNumber(id, patch);
    await this.repo.insertAudit({ id: uuidv7(), actor: ACTOR, action: "number.patch", target: id, detailJson: { ...patch } });
    return updated;
  }
}
