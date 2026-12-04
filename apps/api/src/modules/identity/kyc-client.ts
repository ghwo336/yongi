/**
 * 마루 KYC 서버 포트. 서버가 사용자 대신 부른다 (앱은 KYC 서버를 직접 부르지 않는다).
 * KYC 서버는 공식 문서가 없다: 공개 웹 번들에서 읽은 경로와 모양이다 (docs/wiki/maroo/facts.md "마루 KYC 서버 흐름", 추론).
 * 시험은 이 포트의 가짜나 fetch 가짜를 끼운다. 시험과 개발에서 실제 서버를 부르지 않는다.
 * 규칙: 이름, 전화번호, 생년월일, 쿠키, 서명은 로그와 오류 글에 넣지 않는다.
 */
export const MAROO_KYC = "MAROO_KYC";

/** KYC 서버의 사용자별 로그인 쿠키 (프로세스 메모리에만 둔다). 값은 출력하지 않는다. */
export type KycCookie = string;

export type KycPayload = { name: string; phone: string; birthdate: string };

export type KycVerifyResult =
  | { kind: "verified" }
  | { kind: "taken"; address: string }
  | { kind: "expired" }
  | { kind: "pending" };

export type KycRequestResult = { kind: "sent"; resendCooldownSec?: number } | { kind: "taken"; address: string };

/**
 * `unauthorized`: KYC 로그인이 없거나 지났다. `rejected`: KYC가 입력이나 서명을 받아 주지 않았다. `unavailable`: 닿지 않았다, 5xx, 모르는 모양.
 */
export class MarooKycError extends Error {
  constructor(readonly kind: "unauthorized" | "rejected" | "unavailable", message: string) {
    super(message);
    this.name = "MarooKycError";
  }
}

export interface MarooKycPort {
  /** POST /api/v1/auth/message {address} -> SIWE 문장 */
  message(address: string): Promise<string>;
  /** POST /api/v1/auth/signin {message, signature} -> 세션 쿠키 */
  signin(args: { message: string; signature: string }): Promise<KycCookie>;
  /** POST /api/v1/kyc/request */
  request(cookie: KycCookie, payload: KycPayload): Promise<KycRequestResult>;
  /** POST /api/v1/kyc/verify */
  verify(cookie: KycCookie): Promise<KycVerifyResult>;
}
