import { describe, expect, it } from "vitest";
import { assertNumberAllowed, maskNumber, NumberNotAllowedError } from "./allowlist";

describe("번호 목록", () => {
  it("목록 안 번호는 통과, 밖은 던진다 (오류 글에 번호 전문 없음)", () => {
    expect(() => assertNumberAllowed("+821012345678", ["+821012345678"])).not.toThrow();
    expect(() => assertNumberAllowed("+821012345678", ["+821099998888"])).toThrow(NumberNotAllowedError);
    expect(() => assertNumberAllowed("+821012345678", [])).toThrow(/5678/);
    try {
      assertNumberAllowed("+821012345678", []);
    } catch (e) {
      expect((e as Error).message).not.toContain("+8210");
    }
  });

  it("끝 4자리만 남기고 가린다", () => {
    expect(maskNumber("+821012345678")).toBe("***5678");
  });

  it("부분 일치, 공백 낀 값은 통과하지 않는다", () => {
    expect(() => assertNumberAllowed("+82101234567", ["+821012345678"])).toThrow();
    expect(() => assertNumberAllowed(" +821012345678", ["+821012345678"])).toThrow();
  });
});
