import { Inject, Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import type { Address, IdentityCompleteResponse, IdentityRequestBody, IdentityRequestResponse, IdentityStartResponse, IdentityView } from "@yongi/shared";
import { AppError } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent } from "../../common/events";
import { MAROO_KYC, MarooKycError } from "./kyc-client";
import type { KycPayload, MarooKycPort } from "./kyc-client";
import { KycSessions } from "./kyc-sessions";
import { IdentityRepository } from "./identity.repository";

export const IDENTITY_PROVIDER = "kakao";
/** 마루 KYC 서버가 인증됐다고 답했을 때 남기는 표시. 체인 attestation uid를 어디서 읽는지는 미확인(확인 필요: 마루 팀)이라 uid 대신 이 글을 둔다. */
export const KYC_SERVER_ATTESTATION = "maroo-kyc-server";
/** KYC 서버가 다시 보내기 대기 시간을 알려 주지 않을 때 */
export const DEFAULT_RESEND_COOLDOWN_SEC = 30;
const METHOD_LABEL = "카카오로 됨";

/** KYC 서버에 보낼 모양. 전화번호는 010-0000-0000, 생년월일은 앱이 만든 YYYY.MM.DD 그대로 (KYC 쪽 기대 모양은 미확인). */
export function toKycPayload(body: IdentityRequestBody): KycPayload {
  const d = body.phone.replace(/\D/g, "");
  return { name: body.name, phone: d.slice(0, 3) + "-" + d.slice(3, 7) + "-" + d.slice(7), birthdate: body.birth };
}

/**
 * 본인 인증 (마루 KYC). 서버가 사용자 대신 KYC 서버를 부른다: 로그인(SIWE 서명) -> 요청 -> 완료 확인.
 * 이름, 전화번호, 생년월일은 저장하지 않고 로그, 오류 글에도 넣지 않는다 (이 클래스는 로그를 쓰지 않는다).
 * 결과가 인증됨이면 행을 남긴다 (표시용 캐시).
 */
@Injectable()
export class IdentityService {
  constructor(
    @Inject(IdentityRepository) private readonly repo: IdentityRepository,
    @Inject(MAROO_KYC) private readonly kyc: MarooKycPort,
    @Inject(KycSessions) private readonly sessions: KycSessions,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** KYC 로그인 문장. 사용자 지갑 주소로 받는다. */
  async start(walletAddress: Address): Promise<IdentityStartResponse> {
    return { message: await this.guard(() => this.kyc.message(walletAddress)) };
  }

  /** 앱이 파우치로 서명한 문장을 KYC에 넘겨 로그인한다. 쿠키는 이 사용자 몫으로 메모리에만 둔다. 내 주소가 아닌 문장은 거절한다. */
  async signin(userId: string, walletAddress: Address, message: string, signature: string): Promise<void> {
    if (!message.toLowerCase().includes(walletAddress.toLowerCase())) throw new AppError("VALIDATION", "서명할 문장이 내 지갑 것이 아니다", { field: "message" });
    try {
      this.sessions.set(userId, await this.kyc.signin({ message, signature }));
    } catch (e) {
      throw this.toAppError(e, "signature");
    }
  }

  async request(userId: string, body: IdentityRequestBody): Promise<IdentityRequestResponse> {
    this.assertNotFuture(body.birth);
    const cookie = this.sessions.get(userId);
    if (cookie === undefined) return { status: "signin" };
    try {
      const result = await this.kyc.request(cookie, toKycPayload(body));
      if (result.kind === "taken") return { status: "taken", address: result.address };
      return { status: "sent", resendCooldownSec: result.resendCooldownSec ?? DEFAULT_RESEND_COOLDOWN_SEC };
    } catch (e) {
      if (e instanceof MarooKycError && e.kind === "unauthorized") {
        this.sessions.delete(userId);
        return { status: "signin" };
      }
      throw this.toAppError(e);
    }
  }

  /**
   * 승인했는지 확인. 폴링으로 반복 호출된다.
   * 가정(미확인): KYC가 승인 전에 무엇을 주는지 모른다. 인증됨도 이미 인증도 요청 없음도 아닌 모든 응답은 "아직"(pending)이다.
   */
  async complete(userId: string): Promise<IdentityCompleteResponse> {
    const cookie = this.sessions.get(userId);
    if (cookie === undefined) return { status: "expired" };
    let result;
    try {
      result = await this.kyc.verify(cookie);
    } catch (e) {
      if (e instanceof MarooKycError && e.kind === "unauthorized") {
        this.sessions.delete(userId);
        return { status: "expired" };
      }
      throw this.toAppError(e);
    }
    if (result.kind === "taken") return { status: "taken", address: result.address };
    if (result.kind === "expired") return { status: "expired" };
    if (result.kind === "pending") return { status: "pending" };
    await this.repo.upsert({ userId, provider: IDENTITY_PROVIDER, attestationUid: KYC_SERVER_ATTESTATION, status: "verified", checkedAt: new Date(this.clock.nowMs()) });
    this.sessions.delete(userId);
    return { status: "verified", identity: { verified: true, methodLabel: METHOD_LABEL } };
  }

  /** 표시용 상태 (`GET /me`의 identity). */
  async status(userId: string): Promise<IdentityView> {
    const row = await this.repo.find(userId);
    return row?.status === "verified" ? { verified: true, methodLabel: METHOD_LABEL } : { verified: false };
  }

  @OnEvent(EVENTS.accountDeleted)
  async onAccountDeleted(event: AccountDeletedEvent): Promise<void> {
    this.sessions.delete(event.userId);
    await this.repo.remove(event.userId);
  }

  private assertNotFuture(birth: string): void {
    const today = new Date(this.clock.nowMs()).toISOString().slice(0, 10).replaceAll("-", ".");
    if (birth > today) throw new AppError("VALIDATION", "생년월일이 올바르지 않다", { field: "birth" });
  }

  private async guard<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (e) {
      throw this.toAppError(e);
    }
  }

  /** 글에는 원인을 싣지 않는다 (입력값, 쿠키, 서명이 들어갈 수 있다). */
  private toAppError(e: unknown, field?: string): AppError {
    if (e instanceof MarooKycError && e.kind === "rejected") return new AppError("VALIDATION", "KYC 서버가 받아 주지 않았다", field === undefined ? {} : { field });
    return new AppError("SERVICE_UNAVAILABLE", "마루 KYC 서버가 지금 답하지 못한다");
  }
}
