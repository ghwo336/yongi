import { randomBytes } from "node:crypto";

let lastMs = 0;
let seq = 0;

/**
 * UUID v7 (RFC 9562, 방법 1: 12비트 카운터). 같은 밀리초에 여러 개를 만들어도 만든 순서대로 문자열 정렬이 된다
 * (chat_messages.id = eventId는 시간순이어야 한다). ID는 UUID v7 (data-model.md).
 */
export function uuidv7(nowMs: number = Date.now()): string {
  let ms = nowMs;
  if (ms <= lastMs) {
    ms = lastMs;
    seq += 1;
    if (seq > 0xfff) {
      ms += 1;
      seq = 0;
    }
  } else {
    seq = 0;
  }
  lastMs = ms;
  const rand = randomBytes(8);
  const hex = (n: number, width: number): string => n.toString(16).padStart(width, "0");
  const tsHex = hex(ms, 12);
  const variant = (((rand[0] ?? 0) & 0x3f) | 0x80).toString(16).padStart(2, "0");
  const rest = Buffer.from(rand.subarray(1)).toString("hex");
  return (
    tsHex.slice(0, 8) + "-" + tsHex.slice(8, 12) + "-7" + hex(seq, 3) + "-" + variant + rest.slice(0, 2) + "-" + rest.slice(2, 14)
  );
}
