import { describe, expect, it } from "vitest";
import { keccak256Hex, utf8Bytes } from "./keccak";

/** viem keccak256으로 한 번 계산해 굳힌 값. 블록 경계(136바이트)의 앞뒤와 두 블록 경계(272)를 덮는다. */
const VECTORS: Array<[number, string]> = [
  [0, "c5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470"],
  [1, "3ac225168df54212a25c1c01fd35bebfea408fdac2e31ddd6f80a4bbf9a5f1cb"],
  [135, "34367dc248bbd832f4e3e69dfaac2f92638bd0bbd18f2912ba4ef454919cf446"],
  [136, "a6c4d403279fe3e0af03729caada8374b5ca54d8065329a3ebcaeb4b60aa386e"],
  [137, "d869f639c7046b4929fc92a4d988a8b22c55fbadb802c0c66ebcd484f1915f39"],
  [271, "132f47effd6c8b1b299efa53fe68aece77ec8ae4eb2e294f668eec94f76001e1"],
  [272, "cf7fcd4f705ee749930d19ca84561a9bf62516bd90a471545fa2f49fdc7e63c8"],
];

describe("keccak256Hex (순수 TypeScript)", () => {
  it.each(VECTORS)("'a' x %i", (n, expected) => {
    expect(keccak256Hex(utf8Bytes("a".repeat(n)))).toBe(expected);
  });
  it("abc", () => {
    expect(keccak256Hex(utf8Bytes("abc"))).toBe("4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45");
  });
  it("한글과 이모지가 섞인 글", () => {
    expect(keccak256Hex(utf8Bytes("용이 심부름 order-mock 😀"))).toBe("21aee968700c8e146f748dd4302d2e7482155c2103a2406d3985a4d77a082a4f");
  });
  it("utf8Bytes: 한글은 3바이트, 이모지는 4바이트", () => {
    expect(utf8Bytes("가")).toEqual([0xea, 0xb0, 0x80]);
    expect(utf8Bytes("😀")).toEqual([0xf0, 0x9f, 0x98, 0x80]);
  });
});
