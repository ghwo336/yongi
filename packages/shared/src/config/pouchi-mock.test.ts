import { describe, expect, it } from "vitest";
import { POUCHI_MOCK_LOGIN_PREFIX, POUCHI_MOCK_RESULT_PREFIX } from "./pouchi-mock";

describe("파우치 목 글 모양", () => {
  it("로그인과 서명 결과 접두사가 서로 다르고 콜론으로 끝난다", () => {
    expect(POUCHI_MOCK_LOGIN_PREFIX).not.toBe(POUCHI_MOCK_RESULT_PREFIX);
    expect(POUCHI_MOCK_LOGIN_PREFIX.endsWith(":")).toBe(true);
    expect(POUCHI_MOCK_RESULT_PREFIX.endsWith(":")).toBe(true);
  });
});
