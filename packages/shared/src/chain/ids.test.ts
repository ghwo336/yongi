import { describe, expect, it } from "vitest";
import { bytes32ToErrandRef, errandRefToBytes32, onchainServiceId } from "./ids";

describe("onchainServiceId", () => {
  it("keccak256(문자열): 알려진 값과 같다", () => {
    // keccak256("") 와 keccak256("abc")
    expect(onchainServiceId("")).toBe("0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470");
    expect(onchainServiceId("abc")).toBe("0x4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45");
  });
  it("서비스마다 다르고 결정적이다", () => {
    expect(onchainServiceId("order-mock")).toBe(onchainServiceId("order-mock"));
    expect(onchainServiceId("order-mock")).not.toBe(onchainServiceId("reservation-mock"));
    expect(onchainServiceId("order-mock")).toMatch(/^0x[0-9a-f]{64}$/);
  });
});

describe("errandRef <-> bytes32", () => {
  const id = "01a22fc8-0090-7000-8ef6-b81aff1bc265";
  it("왼쪽 0으로 채우고 되돌린다", () => {
    const ref = errandRefToBytes32(id);
    expect(ref).toBe("0x" + "0".repeat(32) + "01a22fc800907000" + "8ef6b81aff1bc265");
    expect(bytes32ToErrandRef(ref)).toBe(id);
    expect(errandRefToBytes32(id.toUpperCase())).toBe(ref);
  });
  it("UUID가 아니면 던진다", () => {
    expect(() => errandRefToBytes32("nope")).toThrow(RangeError);
    expect(() => bytes32ToErrandRef("0x" + "ab".repeat(32))).toThrow(RangeError);
  });
});
