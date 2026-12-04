import { POUCHI_MOCK_LOGIN_PREFIX, POUCHI_MOCK_RESULT_PREFIX } from "@yongi/shared";
import { PouchiError } from "./types";
import type { PouchiConfig, PouchiLoginResult, PouchiNative, SignRequestInput, SignRequestResult } from "./types";

/** 목이 다음 호출에서 하는 일. 시험과 목 지갑 모드가 정한다. */
export type MockLoginOutcome = PouchiLoginResult | "cancelled";
export type MockSignOutcome = SignRequestResult["status"] | "throw";

export type MockPouchiOptions = {
  login?: MockLoginOutcome[];
  sign?: MockSignOutcome[];
};

export type MockPouchi = PouchiNative & {
  /** 부른 기록 (시험용). */
  readonly calls: { configure: PouchiConfig[]; login: number; sign: SignRequestInput[]; signSiweMessage: string[]; logout: number };
  /** 다음 호출들의 결과를 이어 붙인다. 비면 로그인은 새 세션 핸들, 서명은 approved. */
  queueLogin(...outcomes: MockLoginOutcome[]): void;
  queueSign(...outcomes: MockSignOutcome[]): void;
  /** 지금 열린 창을 끝낸다 (창이 떠 있는 동안 상태를 시험할 때). 대기 중인 호출이 없으면 아무 일 없다. */
  settle(): void;
};

/**
 * 네이티브 SDK 없이 도는 목 구현 (pouchi-native.md "테스트 기준": 승인, 거절, 닫음, 시간 초과).
 * 규칙은 실제와 같다: configure 먼저, 앱당 파우치 작업은 한 번에 하나, 창을 닫으면 cancelled.
 * `holdWindow`가 참이면 호출이 settle()까지 끝나지 않는다.
 */
export function createMockPouchi(options: MockPouchiOptions = {}, holdWindow = false): MockPouchi {
  const loginQueue: MockLoginOutcome[] = [...(options.login ?? [])];
  const signQueue: MockSignOutcome[] = [...(options.sign ?? [])];
  const calls = { configure: [] as PouchiConfig[], login: 0, sign: [] as SignRequestInput[], signSiweMessage: [] as string[], logout: 0 };
  let configured = false;
  let open = false;
  let release: (() => void) | undefined;
  let handleSeq = 0;

  const requireConfigured = (): void => {
    if (!configured) throw new PouchiError("NOT_CONFIGURED", "configure를 먼저 부른다");
  };
  const enterWindow = async (): Promise<void> => {
    if (open) throw new PouchiError("BUSY", "파우치 창이 이미 열려 있다");
    open = true;
    if (holdWindow) await new Promise<void>((resolve) => (release = resolve));
  };
  const leaveWindow = (): void => {
    open = false;
    release = undefined;
  };

  return {
    calls,
    configure(config) {
      calls.configure.push(config);
      configured = true;
    },
    async login() {
      requireConfigured();
      calls.login += 1;
      await enterWindow();
      try {
        const next = loginQueue.shift();
        if (next === "cancelled") throw new PouchiError("LOGIN_CANCELLED", "로그인 창을 닫았다");
        if (next) return next;
        handleSeq += 1;
        return { kind: "session_handle", value: POUCHI_MOCK_LOGIN_PREFIX + "dev-" + String(handleSeq) };
      } finally {
        leaveWindow();
      }
    },
    async openSignRequest(input) {
      requireConfigured();
      calls.sign.push(input);
      await enterWindow();
      try {
        const next = signQueue.shift() ?? "approved";
        if (next === "throw") throw new Error("mock sign failure");
        return next === "approved" ? { status: next, resultHandle: POUCHI_MOCK_RESULT_PREFIX + input.requestId } : { status: next };
      } finally {
        leaveWindow();
      }
    },
    async signSiweMessage(message) {
      requireConfigured();
      calls.signSiweMessage.push(message);
      await enterWindow();
      try {
        // 가짜 서명 (65바이트 모양, 실제 서명이 아니다). 목 KYC만 받아 준다
        return "0x" + "ab".repeat(65);
      } finally {
        leaveWindow();
      }
    },
    async logout() {
      requireConfigured();
      calls.logout += 1;
    },
    queueLogin(...outcomes) {
      loginQueue.push(...outcomes);
    },
    queueSign(...outcomes) {
      signQueue.push(...outcomes);
    },
    settle() {
      release?.();
    },
  };
}
