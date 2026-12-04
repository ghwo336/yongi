import { createNativePouchi } from "./real";
import { PouchiError } from "./types";
import type { PouchiConfig, PouchiLoginResult, PouchiNative, SignRequestInput, SignRequestResult } from "./types";

export * from "./types";

/**
 * 모든 호출이 NOT_IMPLEMENTED로 던지는 자리표시 구현. 기본 구현은 아니다 (시험이 끼워 쓴다).
 * 기본은 실제 네이티브 구현이다 (`real.ts`): 네이티브 모듈이나 파우치 SDK가 없으면 NATIVE_MODULE_MISSING, SDK_NOT_INSTALLED로 던진다.
 * 목 구현은 `@yongi/pouchi-native/mock`에 있고 시험과 앱의 명시적 개발 목 모드만 `setPouchiNative`로 끼운다
 * (목이 실제 서명처럼 승인되는 일이 없게, pouchi-native.md "테스트 기준").
 */
export const unavailablePouchi: PouchiNative = {
  configure: () => undefined,
  login: () => Promise.reject(new PouchiError("NOT_IMPLEMENTED", "파우치 네이티브 구현이 아직 없다 (1b)")),
  openSignRequest: () => Promise.reject(new PouchiError("NOT_IMPLEMENTED", "파우치 네이티브 구현이 아직 없다 (1b)")),
  signSiweMessage: () => Promise.reject(new PouchiError("NOT_IMPLEMENTED", "파우치 네이티브 구현이 아직 없다 (1b)")),
  logout: () => Promise.reject(new PouchiError("NOT_IMPLEMENTED", "파우치 네이티브 구현이 아직 없다 (1b)")),
};

let impl: PouchiNative = createNativePouchi();

export function setPouchiNative(next: PouchiNative): void {
  impl = next;
}

export function configure(config: PouchiConfig): void {
  impl.configure(config);
}

export function login(): Promise<PouchiLoginResult> {
  return impl.login();
}

export function openSignRequest(input: SignRequestInput): Promise<SignRequestResult> {
  return impl.openSignRequest(input);
}

export function signSiweMessage(message: string): Promise<string> {
  return impl.signSiweMessage(message);
}

export function logout(): Promise<void> {
  return impl.logout();
}
