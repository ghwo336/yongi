import { PouchiError } from "./types";
import type { PouchiConfig, PouchiLoginResult, PouchiNative, SignRequestInput, SignRequestResult } from "./types";

export * from "./types";

/**
 * 기본 구현은 네이티브 SDK가 없어 모든 호출이 NOT_IMPLEMENTED로 던진다 (네이티브 감싸기는 1b).
 * 목 구현은 `@yongi/pouchi-native/mock`에 있고 시험과 앱의 명시적 개발 목 모드만 `setPouchiNative`로 끼운다
 * (목이 실제 서명처럼 승인되는 일이 없게, pouchi-native.md "테스트 기준").
 */
export const unavailablePouchi: PouchiNative = {
  configure: () => undefined,
  login: () => Promise.reject(new PouchiError("NOT_IMPLEMENTED", "파우치 네이티브 구현이 아직 없다 (1b)")),
  openSignRequest: () => Promise.reject(new PouchiError("NOT_IMPLEMENTED", "파우치 네이티브 구현이 아직 없다 (1b)")),
  logout: () => Promise.reject(new PouchiError("NOT_IMPLEMENTED", "파우치 네이티브 구현이 아직 없다 (1b)")),
};

let impl: PouchiNative = unavailablePouchi;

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

export function logout(): Promise<void> {
  return impl.logout();
}
