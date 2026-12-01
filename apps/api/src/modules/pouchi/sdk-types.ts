/**
 * 파우치 서버 SDK(@pouchi/sdk/server)의 타입 중 이 모듈이 쓰는 것만 옮겨 적었다.
 * SDK 파일은 저장소에 없고(받는 스크립트 vendor/pouchi/fetch-sdk.mjs), 타입 검사와 시험은 SDK 없이도 돌아야 하기 때문이다.
 * 진짜 SDK와의 모양은 loadSdk()로 불러온 값에 쓸 때 맞춰진다.
 */
export type ServerBridgeFlow = "signup" | "login" | "sign" | "restore" | "arm";

export type CompleteBridgeResult =
  | {
      ok: true;
      ownerVerified: boolean;
      claims: { requestId: string; flow: string; aud: string; transactionHash: string | null; sessionHandle: string | null };
      wallet: { tenantId: string; appId: string; walletId: string; walletAddress: string; transferIntentId: string | null };
    }
  | { ok: false; claims: { outcome: string } };

export type SdkClientOptions = {
  apiUrl: string;
  tenantId: string;
  appKey: string;
  bridgeIssuer?: string;
  expectedEnvironment: string;
  expectedChainId: number;
};
