import { requireNativeModule } from "expo-modules-core";

/** 네이티브가 열어 주는 결과 (iOS PouchiResult, Android PouchiResult를 평평하게 편 것). */
export type NativeOpenResult = {
  token: string;
  codeVerifier: string;
  requestId: string;
  flow: string;
  outcome: "success" | "cancelled" | "failed";
  error: string;
};

export type NativeOpenConfig = {
  vaultUrl: string;
  callbackUrl: string;
  issuer: string;
  tenantId: string;
  keyKid: string;
  keyX: string;
  keyY: string;
};

/** 네이티브 모듈 `YongiPouchi`의 함수 (ios/YongiPouchiModule.swift, android/.../YongiPouchiModule.kt). */
export interface YongiPouchiNative {
  /** 파우치 SDK 파일이 이 빌드에 들어 있나. iOS는 xcframework를 받아 두지 않았으면 false. */
  isSdkInstalled(): boolean;
  /** 로그인, 가입, 서명 창을 열고 끝나면 결과. 오류는 `code`가 있는 오류로 거절된다 (SHEET_CANCELLED 등). */
  open(flow: "login" | "signup" | "sign", transferIntentId: string | null, config: NativeOpenConfig): Promise<NativeOpenResult>;
  /** 열려 있는 창을 닫는다. */
  cancel(): void;
}

export const NATIVE_MODULE_NAME = "YongiPouchi";

/** 네이티브 모듈이 이 빌드에 없으면 null (Expo Go, 시험). */
export function loadNativeModule(): YongiPouchiNative | null {
  try {
    return requireNativeModule<YongiPouchiNative>(NATIVE_MODULE_NAME);
  } catch {
    return null;
  }
}
