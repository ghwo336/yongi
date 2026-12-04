import { Inject, Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import type { Address, IdentityResult, IdentityView } from "@yongi/shared";
import { AppError, Hex32Schema } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent } from "../../common/events";
import { ChainReader } from "../chain/chain-reader";
import { IdentityRepository } from "./identity.repository";

/**
 * 본인 인증 시작 주소. Y1(카카오 인증 실기기 스파이크) 전이라 목이다: 앱이 이 주소를 열면 목 인증 화면 흐름이 된다.
 * 실제 인증 창 주소는 Q-11 뒤에 바뀐다.
 */
export const MOCK_IDENTITY_START_URL = "yongi-mock://identity/start";
export const IDENTITY_PROVIDER = "kakao";
const METHOD_LABEL = "카카오로 됨";

/** 본인 인증(카카오 EAS) 시작과 결과 기록. 결과는 체인 attestation이 기준이고 캐시는 표시용이다. */
@Injectable()
export class IdentityService {
  constructor(
    @Inject(IdentityRepository) private readonly repo: IdentityRepository,
    @Inject(ChainReader) private readonly chain: ChainReader,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  start(): { url: string } {
    return { url: MOCK_IDENTITY_START_URL };
  }

  /**
   * 끝난 결과 검증. 인증 창이 돌려준 값에서 attestation id를 꺼내 체인에서 읽는다: 없음, 폐기, 기한 지남, 내 지갑이 아님이면 인증 안 됨.
   * (결과 값의 키는 Q-11이 정한다. 지금은 `attestationUid` 하나를 받는다.)
   */
  async complete(userId: string, walletAddress: Address, result: IdentityResult): Promise<IdentityView> {
    const uid = Hex32Schema.safeParse(result["attestationUid"]);
    if (!uid.success) throw new AppError("VALIDATION", "인증 결과에 attestationUid가 없다", { field: "result.attestationUid" });
    // 고정한 스키마, 발행자가 없으면 여기서 거절한다 (SERVICE_UNAVAILABLE). 있으면 그 스키마와 발행자의 attestation만 인정한다.
    const pinned = this.chain.eas.pinned();
    const attestation = await this.chain.eas.attestation(uid.data);
    const now = this.clock.nowMs();
    const ok =
      attestation !== null &&
      attestation.schema.toLowerCase() === pinned.schema.toLowerCase() &&
      attestation.attester.toLowerCase() === pinned.attester.toLowerCase() &&
      !attestation.revoked &&
      (attestation.expiresAtMs === null || attestation.expiresAtMs > now) &&
      attestation.recipient.toLowerCase() === walletAddress.toLowerCase();
    if (!ok) return { verified: false };
    await this.repo.upsert({ userId, provider: IDENTITY_PROVIDER, attestationUid: uid.data, status: "verified", checkedAt: new Date(now) });
    return { verified: true, methodLabel: METHOD_LABEL };
  }

  /** 표시용 상태 (`GET /me`의 identity). */
  async status(userId: string): Promise<IdentityView> {
    const row = await this.repo.find(userId);
    return row?.status === "verified" ? { verified: true, methodLabel: METHOD_LABEL } : { verified: false };
  }

  @OnEvent(EVENTS.accountDeleted)
  async onAccountDeleted(event: AccountDeletedEvent): Promise<void> {
    await this.repo.remove(event.userId);
  }
}
