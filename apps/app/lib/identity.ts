import type { IdentityResult } from "@yongi/shared";

/**
 * 본인 인증 창 (카카오 인증, EAS). 여는 방식과 `result` 모양은 Q-11이 정한다.
 * 1a에는 기본 구현이 없다: 호출하면 던지고, Verify 화면은 화면을 그대로 둔다 (verify.md "인증 실패, 취소").
 * null = 사용자가 창을 닫음.
 */
export type IdentityAdapter = {
  open(url: string): Promise<IdentityResult | null>;
};

export class IdentityUnavailableError extends Error {
  constructor() {
    super("본인 인증 창을 여는 방식이 아직 정해지지 않았다 (Q-11)");
    this.name = "IdentityUnavailableError";
  }
}

export const identity: IdentityAdapter = {
  open: () => Promise.reject(new IdentityUnavailableError()),
};
