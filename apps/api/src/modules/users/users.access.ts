/**
 * 접근 목록: 이 메서드들은 적힌 모듈만 부른다 (users.md "모듈 접근 목록으로 막는다").
 * 시험이 모듈 소스를 훑어 목록 밖 호출이 없는지 본다.
 */
export const USERS_RESTRICTED_METHODS = {
  getPhoneForHandoff: ["calls"],
  setServerPaused: ["perms"],
  remove: ["account"],
} as const satisfies Record<string, readonly string[]>;
