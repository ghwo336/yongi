import type { Address } from "@yongi/shared";
import type { Hex } from "viem";

/**
 * 파우치 서버 SDK 포트 (pouchi.md). 파우치 SDK를 import하는 곳은 이 모듈 하나다 (code-style.md import 경계).
 * SDK 오류는 AppErrorCode(POUCHI_*)로 바꿔 던진다. 키를 로그에 찍지 않는다.
 */
export const POUCHI_PORT = "POUCHI_PORT";

export type SigningStatus = "pending" | "approved" | "rejected" | "expired";

export interface PouchiPort {
  /** 앱 `login()` 결과 검증 (auth가 부른다). 위조면 AUTH_REQUIRED. `appId`는 로그인한 앱(플랫폼)의 파우치 앱 ID: 서명 요청에 같이 넘긴다 (실제 구현만 준다). */
  verifyLogin(input: { kind: "session_handle" | "access_token"; value: string }): Promise<{ walletId: string; walletAddress: Address; tenantId: string; appId?: string }>;
  /**
   * 길 NA 서명 요청. `walletId`는 요청을 받을 사용자 지갑 (`pouchi_accounts.walletId`). 실제 파우치 구현은 필수이고
   * (없으면 VALIDATION), 목은 쓰지 않는다. `requestId`는 앱이 `openSignRequest`에 그대로 넘기는 불투명 글자다.
   * `idempotencyKey` = errandRef (같은 키는 같은 요청). 결과는 `SignInstruction { mode: 'request' }`가 된다.
   */
  createSignRequest(input: { to: Address; value: bigint; data: Hex; idempotencyKey: string; title: string; walletId?: string; appId?: string }): Promise<{ requestId: string; expiresAtMs: number }>;
  /**
   * 판정 7단계와 응답을 잃었을 때 요청 상태 보기. `idempotencyKey`는 그 요청을 만들 때 준 키다 (결제는 errandRef):
   * 앱이 보낸 요청 id가 이 심부름의 것인지 서버가 확인하는 데 쓴다.
   */
  getSigningRequest(requestId: string): Promise<{ status: SigningStatus; txHash?: Hex; idempotencyKey?: string }>;
  /** 앱이 `SignResult.resultHandle`로 준 브리지 결과를 서버가 확인. */
  completeBridgeResult(resultHandle: string): Promise<{ requestId: string; status: SigningStatus; txHash?: Hex; idempotencyKey?: string }>;
}
