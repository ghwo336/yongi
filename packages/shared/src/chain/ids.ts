import { keccak_256 } from "@noble/hashes/sha3.js";
import { utf8ToBytes } from "@noble/hashes/utils.js";
import type { Hex32 } from "../hex";

const bytesToHex = (bytes: Uint8Array): string => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");

/** 서비스 id의 체인 값: `keccak256(UTF-8 문자열)` (chain.md, errand-router.md). 예: `order-mock`. */
export function onchainServiceId(serviceId: string): Hex32 {
  return ("0x" + bytesToHex(keccak_256(utf8ToBytes(serviceId)))) as Hex32;
}

const UUID_HEX = /^[0-9a-f]{32}$/;

/**
 * errandRef(UUID)를 컨트랙트 결제 키(bytes32)로: UUID 16바이트를 왼쪽 0으로 채운다. 되돌릴 수 있어 인덱서가 로그에서 심부름을 찾는다.
 * 위키가 변환을 정하지 않아 고른 값이다.
 */
export function errandRefToBytes32(errandId: string): Hex32 {
  const hex = errandId.replace(/-/g, "").toLowerCase();
  if (!UUID_HEX.test(hex)) throw new RangeError("errandRef는 UUID여야 한다");
  return ("0x" + "0".repeat(32) + hex) as Hex32;
}

export function bytes32ToErrandRef(ref: string): string {
  const hex = ref.slice(2).toLowerCase();
  if (!/^0{32}[0-9a-f]{32}$/.test(hex)) throw new RangeError("UUID에서 온 errandRef가 아니다");
  const u = hex.slice(32);
  return u.slice(0, 8) + "-" + u.slice(8, 12) + "-" + u.slice(12, 16) + "-" + u.slice(16, 20) + "-" + u.slice(20);
}
