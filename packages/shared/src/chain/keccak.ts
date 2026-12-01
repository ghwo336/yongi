/**
 * keccak-256 (이더리움 방식, 패딩 0x01). 순수 TypeScript: 앱(React Native, Jest), 서버가 같이 쓰므로 ESM 전용 패키지나 Node 모듈에 기대지 않는다.
 * 짧은 글(서비스 id)을 해시하는 용도라 속도보다 읽기 쉬움을 골랐다.
 */
const MASK = (1n << 64n) - 1n;
const ROUND_CONSTANTS: bigint[] = [];
const ROTATIONS: number[][] = [];

(function init(): void {
  let lfsr = 1;
  for (let round = 0; round < 24; round += 1) {
    let rc = 0n;
    for (let j = 0; j < 7; j += 1) {
      if (lfsr & 1) rc |= 1n << BigInt((1 << j) - 1);
      lfsr = lfsr & 0x80 ? ((lfsr << 1) ^ 0x71) & 0xff : (lfsr << 1) & 0xff;
    }
    ROUND_CONSTANTS.push(rc);
  }
  for (let x = 0; x < 5; x += 1) ROTATIONS.push([0, 0, 0, 0, 0]);
  let x = 1;
  let y = 0;
  for (let t = 0; t < 24; t += 1) {
    const row = ROTATIONS[x];
    if (row !== undefined) row[y] = (((t + 1) * (t + 2)) / 2) % 64;
    [x, y] = [y, (2 * x + 3 * y) % 5];
  }
})();

const rotl = (v: bigint, n: number): bigint => (n === 0 ? v : ((v << BigInt(n)) | (v >> BigInt(64 - n))) & MASK);

function permute(state: bigint[]): void {
  const at = (i: number): bigint => state[i] ?? 0n;
  for (let round = 0; round < 24; round += 1) {
    const c: bigint[] = [];
    for (let x = 0; x < 5; x += 1) c.push(at(x) ^ at(x + 5) ^ at(x + 10) ^ at(x + 15) ^ at(x + 20));
    for (let x = 0; x < 5; x += 1) {
      const d = (c[(x + 4) % 5] ?? 0n) ^ rotl(c[(x + 1) % 5] ?? 0n, 1);
      for (let y = 0; y < 5; y += 1) state[x + 5 * y] = at(x + 5 * y) ^ d;
    }
    const b: bigint[] = new Array<bigint>(25).fill(0n);
    for (let x = 0; x < 5; x += 1) {
      for (let y = 0; y < 5; y += 1) b[y + 5 * ((2 * x + 3 * y) % 5)] = rotl(at(x + 5 * y), ROTATIONS[x]?.[y] ?? 0);
    }
    for (let x = 0; x < 5; x += 1) {
      for (let y = 0; y < 5; y += 1) {
        const i = x + 5 * y;
        state[i] = (b[i] ?? 0n) ^ (~(b[((x + 1) % 5) + 5 * y] ?? 0n) & MASK & (b[((x + 2) % 5) + 5 * y] ?? 0n));
      }
    }
    state[0] = at(0) ^ (ROUND_CONSTANTS[round] ?? 0n);
  }
}

/** UTF-8 바이트로 (TextEncoder 없이). */
export function utf8Bytes(text: string): number[] {
  const out: number[] = [];
  for (const ch of text) {
    const cp = ch.codePointAt(0) ?? 0;
    if (cp < 0x80) out.push(cp);
    else if (cp < 0x800) out.push(0xc0 | (cp >> 6), 0x80 | (cp & 63));
    else if (cp < 0x10000) out.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
    else out.push(0xf0 | (cp >> 18), 0x80 | ((cp >> 12) & 63), 0x80 | ((cp >> 6) & 63), 0x80 | (cp & 63));
  }
  return out;
}

export function keccak256Hex(bytes: readonly number[]): string {
  const rate = 136;
  const padded = [...bytes, 0x01];
  while (padded.length % rate !== 0) padded.push(0);
  padded[padded.length - 1] = (padded[padded.length - 1] ?? 0) | 0x80;
  const state: bigint[] = new Array<bigint>(25).fill(0n);
  for (let offset = 0; offset < padded.length; offset += rate) {
    for (let i = 0; i < rate / 8; i += 1) {
      let lane = 0n;
      for (let j = 7; j >= 0; j -= 1) lane = (lane << 8n) | BigInt(padded[offset + i * 8 + j] ?? 0);
      state[i] = (state[i] ?? 0n) ^ lane;
    }
    permute(state);
  }
  let hex = "";
  for (let i = 0; i < 4; i += 1) {
    let lane = state[i] ?? 0n;
    for (let j = 0; j < 8; j += 1) {
      hex += Number(lane & 0xffn).toString(16).padStart(2, "0");
      lane >>= 8n;
    }
  }
  return hex;
}
