import { describe, expect, it } from "vitest";
import { keccak256Hex, utf8Bytes } from "./keccak";

describe("keccak256Hex (순수 TypeScript)", () => {
  it("알려진 값: 빈 글, abc", () => {
    expect(keccak256Hex([])).toBe("c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
    expect(keccak256Hex(utf8Bytes("abc"))).toBe("4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45");
  });
  it("utf8Bytes: 한글은 3바이트, 이모지는 4바이트", () => {
    expect(utf8Bytes("가")).toEqual([0xea, 0xb0, 0x80]);
    expect(utf8Bytes("😀")).toEqual([0xf0, 0x9f, 0x98, 0x80]);
    expect(utf8Bytes("a")).toEqual([0x61]);
  });
});
