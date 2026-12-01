import { fill } from "./fill";

describe("fill", () => {
  it("빈칸을 서버 값으로 채운다", () => {
    expect(fill("{name}에게 시키기", { name: "꽃용이" })).toBe("꽃용이에게 시키기");
    expect(fill("{a}{a}", { a: "x" })).toBe("xx");
  });

  it("값이 없으면 던진다", () => {
    expect(() => fill("{name}", {})).toThrow("name");
  });
});
