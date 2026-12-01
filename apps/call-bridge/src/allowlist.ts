/**
 * 번호 목록 확인. 서버(calls 모듈)가 먼저 검사하지만 브리지가 한 번 더 본다 (CLAUDE.md 12, demo-twilio.md "1차 제한").
 * 전화를 거는 모든 길은 이 함수를 먼저 부른다 (verify 규칙 C12).
 */
export class NumberNotAllowedError extends Error {
  constructor(public readonly last4: string) {
    super("번호 목록 밖 번호라 걸지 않는다 (끝 4자리 " + last4 + ")");
    this.name = "NumberNotAllowedError";
  }
}

export function assertNumberAllowed(to: string, allowed: readonly string[]): void {
  if (!allowed.includes(to)) throw new NumberNotAllowedError(to.slice(-4));
}

export function maskNumber(n: string): string {
  return "***" + n.slice(-4);
}
