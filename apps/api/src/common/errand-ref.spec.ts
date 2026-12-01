import { describe, expect, it } from "vitest";
import { bytes32ToErrandRef, errandRefToBytes32 } from "./errand-ref";
import { uuidv7 } from "./ids";

describe("errandRef <-> bytes32", () => {
  it("UUID를 왼쪽 0으로 채운 32바이트로 바꾸고 되돌린다", () => {
    const id = uuidv7();
    const ref = errandRefToBytes32(id);
    expect(ref).toMatch(/^0x[0-9a-f]{64}$/);
    expect(ref.slice(2, 34)).toBe("0".repeat(32));
    expect(bytes32ToErrandRef(ref)).toBe(id);
  });

  it("UUID가 아니거나 UUID에서 온 값이 아니면 던진다", () => {
    expect(() => errandRefToBytes32("not-a-uuid")).toThrow(RangeError);
    expect(() => bytes32ToErrandRef(("0x" + "ab".repeat(32)) as `0x${string}`)).toThrow(RangeError);
  });
});
