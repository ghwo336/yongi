import { createMockPouchi } from "./mock";
import type { PouchiConfig, PouchiLoginResult, PouchiNative, SignRequestInput, SignRequestResult } from "./types";

export * from "./types";
export { createMockPouchi } from "./mock";
export type { MockLoginOutcome, MockPouchi, MockPouchiOptions, MockSignOutcome } from "./mock";

/**
 * 1a는 목 구현만 있다 (네이티브 SDK 감싸기는 1b, roadmap 12번).
 * 1b에서 네이티브 구현을 `setPouchiNative`로 끼우거나 이 기본값을 바꾼다. 앱은 이 파일의 함수만 부른다.
 */
let impl: PouchiNative = createMockPouchi();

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
