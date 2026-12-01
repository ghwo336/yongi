import { describe, expect, it } from "vitest";
import { TESTNET } from "../config";
import { ErrandEventType } from "../domain/status";
import { CallEventSchema, CallEventsBodySchema, ErrandEventSchema, SignInstructionSchema } from "./index";
import type { CallEvent, ErrandEvent, SignInstruction } from "./index";

/** JSON을 거쳐 다시 읽어도 같다. */
function roundTrip<T>(schema: { parse(v: unknown): T }, value: T): T {
  return schema.parse(JSON.parse(JSON.stringify(value)));
}

const ADDR = "0x" + "ab".repeat(20);
const HASH = "0x" + "cd".repeat(32);
const base = { callRef: "call-1", seq: 1, atMs: 1_700_000_000_000 };

describe("CallEvent 왕복 (종류마다 하나)", () => {
  const samples: CallEvent[] = [
    { ...base, type: "status", status: "ringing" },
    { ...base, seq: 2, type: "line", side: "yongi", text: "안녕하세요, AI 비서예요" },
    { ...base, seq: 3, type: "dtmf", digits: "2#" },
    { ...base, seq: 4, type: "answer", questionId: "q1", answer: "콜키지 2만 원" },
    { ...base, seq: 5, type: "ask_user", questionId: "q2", question: "생년월일 말해도 돼요?", shareKey: "birth" },
    { ...base, seq: 6, type: "ask_user", questionId: "q3", question: "다른 날도 되나요?" },
    { ...base, seq: 7, type: "handoff_requested", reason: "상담원이 본인 확인을 요구" },
    { ...base, seq: 8, type: "ended", reason: "completed", durationSec: 93 },
  ];
  for (const sample of samples) {
    it(sample.type + " seq " + String(sample.seq), () => {
      expect(roundTrip(CallEventSchema, sample)).toEqual(sample);
    });
  }

  it("종류 일곱을 다 덮었다", () => {
    expect(new Set(samples.map((s) => s.type)).size).toBe(7);
  });

  it("본문은 배열", () => {
    expect(roundTrip(CallEventsBodySchema, samples)).toEqual(samples);
  });

  it("status에 ended는 못 실린다 (끝은 ended 사건), seq는 1부터", () => {
    expect(CallEventSchema.safeParse({ ...base, type: "status", status: "ended" }).success).toBe(false);
    expect(CallEventSchema.safeParse({ ...base, seq: 0, type: "dtmf", digits: "1" }).success).toBe(false);
    expect(CallEventSchema.safeParse({ ...base, type: "dtmf", digits: "ab" }).success).toBe(false);
    expect(CallEventSchema.safeParse({ ...base, type: "ended", reason: "weird", durationSec: 1 }).success).toBe(false);
  });
});

describe("ErrandEvent 왕복 (사건 종류마다 하나)", () => {
  for (const type of ErrandEventType.options) {
    it(type, () => {
      const needsCode = type === "blocked" || type === "failed";
      const sample: ErrandEvent = {
        type,
        source: needsCode ? "server" : "user",
        ...(needsCode ? { code: "CHAIN_PAUSED" as const } : {}),
        substep: "x",
        payload: { n: 1, nested: { a: [1, 2] } },
      };
      expect(roundTrip(ErrandEventSchema, sample)).toEqual(sample);
    });
  }

  it("체인 사건은 txHash와 logIndex를 싣는다", () => {
    const sample: ErrandEvent = { type: "paid", source: "chain", txHash: HASH as `0x${string}`, logIndex: 3 };
    expect(roundTrip(ErrandEventSchema, sample)).toEqual(sample);
  });

  it("체인 사건은 txHash, logIndex 둘 다 필수", () => {
    expect(ErrandEventSchema.safeParse({ type: "paid", source: "chain" }).success).toBe(false);
    expect(ErrandEventSchema.safeParse({ type: "paid", source: "chain", txHash: HASH }).success).toBe(false);
    expect(ErrandEventSchema.safeParse({ type: "paid", source: "chain", logIndex: 0 }).success).toBe(false);
    expect(ErrandEventSchema.safeParse({ type: "paid", source: "chain", txHash: HASH, logIndex: 0 }).success).toBe(true);
    expect(ErrandEventSchema.safeParse({ type: "paid", source: "server" }).success).toBe(true);
  });

  it("blocked, failed는 code가 필수", () => {
    expect(ErrandEventSchema.safeParse({ type: "blocked", source: "server" }).success).toBe(false);
    expect(ErrandEventSchema.safeParse({ type: "failed", source: "bridge" }).success).toBe(false);
    expect(ErrandEventSchema.safeParse({ type: "progressed", source: "bridge" }).success).toBe(true);
  });

  it("모르는 사건 이름, 출처, 코드, 해시 모양은 거절", () => {
    expect(ErrandEventSchema.safeParse({ type: "nope", source: "user" }).success).toBe(false);
    expect(ErrandEventSchema.safeParse({ type: "created", source: "alien" }).success).toBe(false);
    expect(ErrandEventSchema.safeParse({ type: "failed", source: "user", code: "NOPE" }).success).toBe(false);
    expect(ErrandEventSchema.safeParse({ type: "paid", source: "chain", txHash: "0x12" }).success).toBe(false);
  });
});

describe("SignInstruction 왕복 (종류마다 하나)", () => {
  const request: SignInstruction = { mode: "request", requestId: "req-1", title: "점심 결제", expiresAtMs: 1_700_000_300_000 };
  const calls: SignInstruction = {
    mode: "calls",
    calls: [
      { to: ADDR as `0x${string}`, value: "12000000000000000000000", data: "0x" },
      { to: ADDR as `0x${string}`, value: "0", data: "0xdeadbeef" },
    ],
    chainId: TESTNET.chainId,
    expiresAtMs: 1_700_000_300_000,
  };

  it("request", () => expect(roundTrip(SignInstructionSchema, request)).toEqual(request));
  it("calls (value는 10진 문자열, 10^21 이상)", () => expect(roundTrip(SignInstructionSchema, calls)).toEqual(calls));

  it("모양이 틀리면 거절", () => {
    expect(SignInstructionSchema.safeParse({ mode: "delegated" }).success).toBe(false);
    expect(SignInstructionSchema.safeParse({ ...calls, calls: [] }).success).toBe(false);
    expect(
      SignInstructionSchema.safeParse({ ...calls, calls: [{ to: "0x12", value: "1", data: "0x" }] }).success,
    ).toBe(false);
    expect(
      SignInstructionSchema.safeParse({ ...calls, calls: [{ to: ADDR, value: 1, data: "0x" }] }).success,
    ).toBe(false);
    expect(
      SignInstructionSchema.safeParse({ ...calls, calls: [{ to: ADDR, value: "1", data: "0xabc" }] }).success,
    ).toBe(false);
  });
});
