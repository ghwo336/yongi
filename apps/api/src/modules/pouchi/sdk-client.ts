import { getChainConfig } from "@yongi/shared";
import type { PouchiConfig } from "../../config/config";
import { loadSdk } from "./sdk-loader";
import type { CompleteBridgeResult, ServerBridgeFlow } from "./sdk-types";

/**
 * 어댑터가 쓰는 파우치 서버 SDK 함수 셋 (`@pouchi/sdk/server`의 `ServerWaasBridgeClient` 일부, 모양은 sdk-types.ts).
 * 진짜 클라이언트는 이 모양에 그대로 들어맞고, 시험은 같은 모양의 가짜를 끼운다 (네트워크 없이).
 */
export interface PouchiSdkClient {
  createSignRequest(input: {
    appId: string;
    walletId: string;
    requester: { appName: string; origin: string };
    title: string;
    to: `0x${string}`;
    value: string;
    data: `0x${string}`;
    idempotencyKey: string;
  }): Promise<{ request: { id: string }; transferIntentId: string; expiresAt: number }>;
  getSigningRequest(id: string): Promise<{ request: { status: "pending" | "approved" | "rejected" | "expired" | "failed"; expiresAt: number; transactionHash?: `0x${string}` } }>;
  completeBridgeResult(input: { envelope: string; codeVerifier: string; appId: string; requestId: string; flow: ServerBridgeFlow }): Promise<CompleteBridgeResult>;
}

export type PouchiSdkClientFactory = () => Promise<PouchiSdkClient>;

/** 설정 검사가 beta8이면 아래 값들이 있음을 보장한다 (config/env.ts). 빠지면 뜨지 않는다. */
export type RealPouchiSettings = {
  tenantId: string;
  appKey: string;
  apiUrl: string;
  /** 콘솔에 등록한 앱 ID들 (iOS 번들 ID, Android 패키지 이름이 다르면 둘). 첫 값이 기본. */
  appIds: string[];
  appOrigin: string;
  appName: string;
  bridgeIssuer?: string;
  environment: string;
};

export function realSettings(config: PouchiConfig): RealPouchiSettings {
  const { tenantId, appKey, apiUrl, appId, appOrigin } = config;
  if (tenantId === undefined || appKey === undefined || apiUrl === undefined || appId === undefined || appOrigin === undefined) {
    throw new Error("POUCHI_ADAPTER=beta8에는 POUCHI_TENANT_ID, POUCHI_APP_KEY, POUCHI_API_URL, POUCHI_APP_ID, POUCHI_APP_ORIGIN이 필요하다");
  }
  const appIds = appId.split(",").map((v) => v.trim()).filter((v) => v !== "");
  if (appIds.length === 0) throw new Error("POUCHI_APP_ID가 비어 있다");
  return { tenantId, appKey, apiUrl, appIds, appOrigin, appName: config.appName ?? "용이", bridgeIssuer: config.bridgeIssuer, environment: config.environment ?? "sandbox" };
}

/**
 * 진짜 서버 클라이언트 만들기. 처음 쓸 때 파우치 API에 한 번 물어 키의 테넌트, 환경, 체인이 기대와 같은지 확인한다
 * (다르면 SDK가 연결을 거부한다). 체인 ID는 shared 설정에서 (여기에 두지 않는다).
 */
export function createSdkClientFactory(settings: RealPouchiSettings): PouchiSdkClientFactory {
  return async () => {
    const sdk = await loadSdk();
    return sdk.createVerifiedServerWaasClient({
      apiUrl: settings.apiUrl,
      tenantId: settings.tenantId,
      appKey: settings.appKey,
      ...(settings.bridgeIssuer === undefined ? {} : { bridgeIssuer: settings.bridgeIssuer }),
      expectedEnvironment: settings.environment,
      expectedChainId: getChainConfig().chainId,
    });
  };
}
