import { describe, expect, it } from "vitest";
import { hasFinalConsonant, nameForms, withParticle } from "./index";

describe("조사 고르기", () => {
  it("용이 이름 세 모양 (shared.md 예)", () => {
    expect(nameForms("꽃용이")).toEqual({ subject: "꽃용이가", topic: "꽃용이는", object: "꽃용이를" });
  });

  it("받침 있는 이름", () => {
    expect(nameForms("별똥")).toEqual({ subject: "별똥이", topic: "별똥은", object: "별똥을" });
    expect(withParticle("물결", "과/와")).toBe("물결과");
    expect(withParticle("숲", "이에요/예요")).toBe("숲이에요");
  });

  it("으로/로: ㄹ 받침은 로", () => {
    expect(withParticle("서울", "으로/로")).toBe("서울로");
    expect(withParticle("부산", "으로/로")).toBe("부산으로");
    expect(withParticle("대구", "으로/로")).toBe("대구로");
  });

  it("숫자는 읽는 소리로", () => {
    expect(withParticle("3", "이/가")).toBe("3이");
    expect(withParticle("2", "이/가")).toBe("2가");
    expect(withParticle("7", "으로/로")).toBe("7로");
  });

  it("알 수 없으면 괄호 표기", () => {
    expect(withParticle("Bob", "이/가")).toBe("Bob이(가)");
    expect(withParticle("", "은/는")).toBe("은(는)");
    expect(hasFinalConsonant("Bob")).toBeUndefined();
    expect(hasFinalConsonant("꽃")).toBe(true);
    expect(hasFinalConsonant("용이")).toBe(false);
  });
});
