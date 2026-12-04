import type { KycCookie, KycPayload, KycRequestResult, KycVerifyResult, MarooKycPort } from "./kyc-client";

/**
 * 목 KYC (MAROO_KYC_URL이 비었을 때, 개발용). 서명은 모양만 본다. 요청은 받고, 첫 확인에서 바로 인증됐다고 답한다.
 * 입력값은 들고 있지 않는다.
 */
export class MockMarooKyc implements MarooKycPort {
  private seq = 0;

  async message(address: string): Promise<string> {
    return "mock-kyc wants you to sign in with your account: " + address + "\nnonce: mock";
  }

  async signin(_args: { message: string; signature: string }): Promise<KycCookie> {
    this.seq += 1;
    return "mock-session-" + String(this.seq);
  }

  async request(_cookie: KycCookie, _payload: KycPayload): Promise<KycRequestResult> {
    return { kind: "sent" };
  }

  async verify(_cookie: KycCookie): Promise<KycVerifyResult> {
    return { kind: "verified" };
  }
}
