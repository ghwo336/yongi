import type { KycPayload, KycRequestOutcome, KycVerifyOutcome, MarooKycClient } from "./maroo-kyc";

/**
 * 목 KYC (개발 목 모드 EXPO_PUBLIC_POUCHI_MOCK=1, 개발 빌드 전용, 시험). 요청은 받고, 확인은 가짜 attestation id를 준다.
 * 가짜 id는 우리 서버의 체인 확인을 통과하지 못한다: 개발 서버가 체인 목을 쓸 때만 인증됨이 된다. 입력값은 들고 있지 않는다.
 */
export const MOCK_ATTESTATION_UID = "0x" + "ab".repeat(32);

export function createMockMarooKyc(): MarooKycClient {
  return {
    async login(_address: string, sign: (message: string) => Promise<string>): Promise<void> {
      await sign("mock-kyc sign-in");
    },
    async request(_payload: KycPayload): Promise<KycRequestOutcome> {
      return { kind: "sent" };
    },
    async verify(): Promise<KycVerifyOutcome> {
      return { kind: "verified", attestationUid: MOCK_ATTESTATION_UID };
    },
    async clear(): Promise<void> {
      return undefined;
    },
  };
}
