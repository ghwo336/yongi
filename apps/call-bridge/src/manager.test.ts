import { CallEventSchema } from "@yongi/shared";
import { describe, expect, it } from "vitest";
import { CallManager } from "./manager";
import { silentLogger } from "./log";
import { MockTelephony } from "./telephony/mock";
import { FakeClock, FIRST_LINE, MemorySink, makePlan, SHOP_NUMBER, USER_NUMBER } from "../test/helpers";

function setup(opts: { allowed?: string[]; handoff?: string[] } = {}) {
  const clock = new FakeClock();
  const sink = new MemorySink();
  const telephony = new MockTelephony();
  const manager = new CallManager({ telephony, sink, clock, allowedCallNumbers: opts.allowed ?? [SHOP_NUMBER], allowedHandoffNumbers: opts.handoff ?? [USER_NUMBER], log: silentLogger });
  return { clock, sink, telephony, manager };
}

describe("계획 받기", () => {
  it("모양이 틀린 본문은 거절하고 걸지 않는다", async () => {
    const { manager, telephony } = setup();
    expect(await manager.start({ to: SHOP_NUMBER })).toMatchObject({ ok: false, code: "invalid_body" });
    expect(await manager.start({ to: "010-1234-5678", plan: makePlan() })).toMatchObject({ ok: false, code: "invalid_body" });
    expect(telephony.calls).toHaveLength(0);
  });

  it("번호 목록 밖 번호는 포트까지 가지 않는다", async () => {
    const { manager, telephony, sink } = setup({ allowed: [USER_NUMBER] });
    const r = await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    expect(r).toMatchObject({ ok: false, code: "number_not_allowed" });
    expect(r.ok ? "" : r.message).not.toContain(SHOP_NUMBER);
    expect(telephony.calls).toHaveLength(0);
    expect(sink.events).toHaveLength(0);
  });

  it("번호 목록이 비면 아무 번호도 안 건다", async () => {
    const { manager, telephony } = setup({ allowed: [] });
    expect(await manager.start({ to: SHOP_NUMBER, plan: makePlan() })).toMatchObject({ ok: false, code: "number_not_allowed" });
    expect(telephony.calls).toHaveLength(0);
  });

  it("넘기기 번호가 목록 밖이면 계획 전체를 거절한다", async () => {
    const { manager, telephony } = setup({ allowed: [SHOP_NUMBER, USER_NUMBER], handoff: [] }); // 거는 목록에 있어도 넘기기 목록에 없으면 안 된다
    const r = await manager.start({ to: SHOP_NUMBER, plan: makePlan({ mode: "support", handoffTo: USER_NUMBER }) });
    expect(r).toMatchObject({ ok: false, code: "number_not_allowed" });
    expect(telephony.calls).toHaveLength(0);
  });

  it("firstLine에 AI 고지가 없으면 거절한다", async () => {
    const { manager, telephony } = setup();
    const r = await manager.start({ to: SHOP_NUMBER, plan: makePlan({ firstLine: "안녕하세요" }) });
    expect(r).toMatchObject({ ok: false, code: "first_line_missing_disclosure" });
    expect(telephony.calls).toHaveLength(0);
  });
});

describe("첫마디", () => {
  it("연결되면 첫 용이 줄은 plan.firstLine 그대로이고 포트도 그것을 말한다", async () => {
    const { manager, telephony, sink } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    const call = telephony.calls[0]!;
    call.emit({ type: "status", status: "dialing" });
    call.emit({ type: "status", status: "ringing" });
    call.emit({ type: "status", status: "in_call" });
    await manager.flush();
    const lines = sink.events.filter((e) => e.type === "line");
    expect(lines[0]).toMatchObject({ side: "yongi", text: FIRST_LINE });
    expect(call.spoken).toEqual([FIRST_LINE]);
    expect(sink.types()).toEqual(["status:dialing", "status:ringing", "status:in_call", "line"]);
  });

  it("고지 전에 포트가 말하려 하면 막고 오류로 끊는다", async () => {
    const { manager, telephony, sink } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    const call = telephony.calls[0]!;
    call.emit({ type: "status", status: "ringing" });
    call.emit({ type: "line", side: "yongi", text: "모델이 만든 첫마디" });
    await manager.flush();
    expect(sink.types()).toEqual(["status:ringing", "ended:error"]);
    expect(call.hungUp).toBe(true);
  });

  it("고객센터는 자동응답 앞에서 번호만 누르고 상담원이 받으면 고지한다", async () => {
    const { manager, telephony, sink } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ mode: "support" }) });
    const call = telephony.calls[0]!;
    call.emit({ type: "status", status: "ivr" });
    expect(call.pressDigits("2")).toBe(true);
    call.emit({ type: "status", status: "with_agent" });
    await manager.flush();
    expect(sink.types()).toEqual(["status:ivr", "dtmf", "status:with_agent", "line"]);
    expect(call.spoken).toEqual([FIRST_LINE]);
  });
});

describe("사건 모양", () => {
  it("callRef 붙고 seq는 1부터 하나씩, 전부 CallEvent 스키마를 통과한다", async () => {
    const { manager, telephony, sink } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    const call = telephony.calls[0]!;
    call.emit({ type: "status", status: "in_call" });
    call.emit({ type: "line", side: "other", text: "x" });
    call.emit({ type: "ended", reason: "completed", durationSec: 0 });
    await manager.flush();
    expect(sink.events.map((e) => e.seq)).toEqual(sink.events.map((_, i) => i + 1));
    expect(sink.events.length).toBeGreaterThanOrEqual(5);
    for (const e of sink.events) {
      expect(CallEventSchema.safeParse(e).success).toBe(true);
      expect(e.callRef).toBe("call-1");
    }
    expect(sink.types().at(-1)).toBe("ended:completed");
  });
});

describe("끼어들기와 질문", () => {
  it("interject는 통화에 들어간다", async () => {
    const { manager, telephony } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    expect(manager.inject("call-1", { kind: "interject", text: "7시 반도 괜찮다고 해 줘" })).toBe("not_ready"); // 첫마디 고지 전
    telephony.calls[0]!.emit({ type: "status", status: "in_call" });
    expect(manager.inject("call-1", { kind: "interject", text: "7시 반도 괜찮다고 해 줘" })).toBe("ok");
    expect(telephony.calls[0]!.interjected).toEqual(["7시 반도 괜찮다고 해 줘"]);
    expect(manager.inject("nope", { kind: "interject", text: "x" })).toBe("unknown_call");
  });

  it("ask_user 답: 허락이면 그 값을 이번 통화 shareable에 더하고, 끝나면 지운다", async () => {
    const { manager, telephony } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ mode: "support", shareable: {} }) });
    const call = telephony.calls[0]!;
    call.emit({ type: "status", status: "with_agent" });
    call.emit({ type: "ask_user", questionId: "ask-1", question: "시험 질문", shareKey: "생년월일" });
    expect(manager.inject("call-1", { kind: "answer", questionId: "other", allow: true })).toBe("no_such_question");
    expect(manager.inject("call-1", { kind: "answer", questionId: "ask-1", allow: true, share: { 생년월일: "시험값" } })).toBe("ok");
    expect(call.answers).toEqual([{ questionId: "ask-1", allow: true }]);
    call.emit({ type: "ended", reason: "completed", durationSec: 0 });
    await manager.flush();
  });

  it("ask_user 60초 답이 없으면 정해진 말을 하고 끊는다", async () => {
    const { manager, telephony, sink, clock } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ mode: "support" }) });
    const call = telephony.calls[0]!;
    call.emit({ type: "status", status: "with_agent" });
    call.emit({ type: "ask_user", questionId: "ask-1", question: "q" });
    clock.advance(59_000);
    expect(call.hungUp).toBe(false);
    clock.advance(1_001);
    await manager.flush();
    expect(call.spoken.at(-1)).toBe("나중에 다시 연락드릴게요");
    expect(sink.types().at(-1)).toBe("ended:no_progress");
  });
});

describe("상한", () => {
  it("통화 최대 시간이 되면 모델이 넘겨도 끊는다 (max_duration, 길이 초 포함)", async () => {
    const { manager, telephony, sink, clock } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ limits: { maxDurationSec: 180, maxHoldSec: 2400, maxDigits: 3 } }) });
    const call = telephony.calls[0]!;
    call.emit({ type: "status", status: "in_call" });
    clock.advance(179_000);
    expect(call.hungUp).toBe(false);
    clock.advance(1_000);
    await manager.flush();
    expect(call.hungUp).toBe(true);
    const end = sink.events.at(-1)!;
    expect(end).toMatchObject({ type: "ended", reason: "max_duration", durationSec: 180 });
    expect(sink.types().at(-2)).toBe("status:wrapping_up");
  });

  it("대기는 통화 시간에서 빼고, 대기 상한은 따로 센다 (hold_timeout)", async () => {
    const { manager, telephony, sink, clock } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ mode: "support", limits: { maxDurationSec: 900, maxHoldSec: 2400, maxDigits: 3 } }) });
    const call = telephony.calls[0]!;
    call.emit({ type: "status", status: "ivr" });
    call.emit({ type: "status", status: "on_hold" });
    clock.advance(2_399_000);
    expect(call.hungUp).toBe(false); // 대기 40분 가까이 있어도 통화 시간(15분)에는 안 센다
    clock.advance(1_000);
    await manager.flush();
    expect(sink.events.at(-1)).toMatchObject({ type: "ended", reason: "hold_timeout" });
  });

  it("번호 누르기가 maxDigits 번을 넘으면 그 번호는 보내지 않고 끊는다", async () => {
    const { manager, telephony, sink } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ mode: "support", limits: { maxDurationSec: 900, maxHoldSec: 2400, maxDigits: 2 } }) });
    const call = telephony.calls[0]!;
    call.emit({ type: "status", status: "ivr" });
    expect(["1", "2", "3"].map((d) => call.pressDigits(d))).toEqual([true, true, false]); // 셋째는 누르기 전에 막힌다
    await manager.flush();
    expect(sink.events.filter((e) => e.type === "dtmf")).toHaveLength(2);
    expect(sink.types().at(-1)).toBe("ended:ivr_stuck");
    expect(call.hungUp).toBe(true);
  });
});

describe("끊기와 넘기기", () => {
  it("사용자가 끊으면 user_hangup", async () => {
    const { manager, telephony, sink } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    telephony.calls[0]!.emit({ type: "status", status: "in_call" });
    expect(manager.hangup("call-1")).toBe("ok");
    await manager.flush();
    expect(telephony.calls[0]!.hungUp).toBe(true);
    expect(sink.types().at(-1)).toBe("ended:user_hangup");
    expect(manager.hangup("nope")).toBe("unknown_call");
  });

  it("handoffTo가 없거나 shop이면 넘기지 못한다", async () => {
    const { manager } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ callRef: "a" }) });
    expect(manager.requestHandoff("a")).toBe("not_possible");
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ callRef: "b", mode: "support" }) });
    expect(manager.requestHandoff("b")).toBe("not_possible");
  });

  it("넘기기: 포트가 사용자 번호(handoffTo)로 이어 준다", async () => {
    const { manager, telephony } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ mode: "support", handoffTo: USER_NUMBER }) });
    expect(manager.requestHandoff("call-1")).toBe("ok");
    expect(telephony.calls[0]!.handoffTo).toBe(USER_NUMBER);
  });

  it("상담원 요청(handoff_requested)은 handoffTo가 있는 support 통화에서만 나간다", async () => {
    const { manager, telephony, sink } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ callRef: "a", mode: "support" }) });
    const a = telephony.calls[0]!;
    a.emit({ type: "status", status: "with_agent" });
    a.emit({ type: "handoff_requested", reason: "본인 통화 요구" });
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ callRef: "b", mode: "support", handoffTo: USER_NUMBER }) });
    const b = telephony.calls[1]!;
    b.emit({ type: "status", status: "with_agent" });
    b.emit({ type: "handoff_requested", reason: "본인 통화 요구" });
    await manager.flush();
    expect(sink.events.filter((e) => e.type === "handoff_requested").map((e) => e.callRef)).toEqual(["b"]);
  });
});

describe("고지 전 사건 (M1)", () => {
  it("받는 쪽 말(자동응답 안내, 여보세요)은 고지 전에도 올라오고 통화는 이어진다", async () => {
    const { manager, telephony, sink } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    const call = telephony.calls[0]!;
    call.emit({ type: "status", status: "ringing" });
    call.emit({ type: "line", side: "other", text: "(시험) 여보세요" });
    call.emit({ type: "status", status: "in_call" });
    await manager.flush();
    expect(sink.types()).toEqual(["status:ringing", "line", "status:in_call", "line"]);
    expect(sink.events[1]).toMatchObject({ side: "other" });
    expect(sink.events[3]).toMatchObject({ side: "yongi", text: FIRST_LINE });
  });

  it("자동응답 중 받는 쪽 안내 줄도 통화를 끊지 않는다", async () => {
    const { manager, telephony, sink } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ mode: "support" }) });
    const call = telephony.calls[0]!;
    call.emit({ type: "status", status: "ivr" });
    call.emit({ type: "line", side: "other", text: "(시험) 안내" });
    await manager.flush();
    expect(sink.types()).toEqual(["status:ivr", "line"]);
    expect(call.hungUp).toBe(false);
  });

  it("고지 전 용이 말, 질문, 넘기기 요청은 각각 규칙 위반으로 끊는다", async () => {
    for (const draft of [
      { type: "ask_user", questionId: "a", question: "q" },
      { type: "handoff_requested", reason: "r" },
    ] as const) {
      const { manager, telephony, sink } = setup();
      await manager.start({ to: SHOP_NUMBER, plan: makePlan({ mode: "support", handoffTo: USER_NUMBER }) });
      telephony.calls[0]!.emit({ type: "status", status: "ivr" });
      telephony.calls[0]!.emit(draft);
      await manager.flush();
      expect(sink.types().at(-1)).toBe("ended:error");
    }
  });
});

describe("포트 문 (M2)", () => {
  it("첫마디 전에는 용이 말을 보내지 않고, 뒤에는 보낸다", async () => {
    const { manager, telephony, sink } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    const call = telephony.calls[0]!;
    expect(call.say("모델 말")).toBe(false);
    call.emit({ type: "status", status: "in_call" });
    expect(call.say("모델 말")).toBe(true);
    await manager.flush();
    expect(sink.types()).toEqual(["status:in_call", "line", "line"]);
    expect(sink.events.map((e) => (e.type === "line" ? e.text : ""))).toEqual(["", FIRST_LINE, "모델 말"]);
  });

  it("승인 없이 올라온 번호 누르기는 규칙 위반으로 끊는다", async () => {
    const { manager, telephony, sink } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ mode: "support" }) });
    const call = telephony.calls[0]!;
    call.emit({ type: "status", status: "ivr" });
    call.emit({ type: "dtmf", digits: "1" });
    await manager.flush();
    expect(sink.types()).toEqual(["status:ivr", "status:wrapping_up", "ended:error"]);
  });

  it("끝난 통화에는 번호도 말도 승인하지 않는다", async () => {
    const { manager, telephony } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    const call = telephony.calls[0]!;
    call.emit({ type: "status", status: "in_call" });
    manager.hangup("call-1");
    expect(call.pressDigits("1")).toBe(false);
    expect(call.say("x")).toBe(false);
  });
});

describe("검토 반영 (minor)", () => {
  it("받기 전(dialing, ringing)에 plan.limits.maxDurationSec이 지나면 no_answer로 끝난다", async () => {
    const { manager, telephony, sink, clock } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ limits: { maxDurationSec: 30, maxHoldSec: 10, maxDigits: 3 } }) });
    telephony.calls[0]!.emit({ type: "status", status: "ringing" });
    clock.advance(29_000);
    expect(telephony.calls[0]!.hungUp).toBe(false);
    clock.advance(1_000);
    await manager.flush();
    expect(sink.events.at(-1)).toMatchObject({ type: "ended", reason: "no_answer", durationSec: 0 });
    expect(telephony.calls[0]!.hungUp).toBe(true);
  });

  it("대기는 구간마다 따로 세지 않고 통화 전체에서 누적한다", async () => {
    const { manager, telephony, sink, clock } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ mode: "support", limits: { maxDurationSec: 900, maxHoldSec: 100, maxDigits: 3 } }) });
    const call = telephony.calls[0]!;
    call.emit({ type: "status", status: "ivr" });
    call.emit({ type: "status", status: "on_hold" });
    clock.advance(60_000);
    call.emit({ type: "status", status: "ivr" });
    call.emit({ type: "status", status: "on_hold" });
    clock.advance(39_000);
    expect(call.hungUp).toBe(false);
    clock.advance(1_000);
    await manager.flush();
    expect(sink.events.at(-1)).toMatchObject({ type: "ended", reason: "hold_timeout" });
  });

  it("허락은 물은 shareKey 하나만 더한다, 다른 키가 섞이면 거절하고 대기를 유지한다", async () => {
    const { manager, telephony } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ mode: "support", shareable: {} }) });
    const call = telephony.calls[0]!;
    call.emit({ type: "status", status: "with_agent" });
    call.emit({ type: "ask_user", questionId: "ask-1", question: "q", shareKey: "생년월일" });
    expect(manager.inject("call-1", { kind: "answer", questionId: "ask-1", allow: true, share: { 생년월일: "a", 예약번호: "b" } })).toBe("share_not_allowed");
    expect(call.answers).toEqual([]);
    expect(manager.inject("call-1", { kind: "answer", questionId: "ask-1", allow: true, share: { 생년월일: "a" } })).toBe("ok");
    expect(call.answers).toEqual([{ questionId: "ask-1", allow: true }]);
  });

  it("shareKey 없이 물은 질문에는 값을 더할 수 없다", async () => {
    const { manager, telephony } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ mode: "support" }) });
    const call = telephony.calls[0]!;
    call.emit({ type: "status", status: "with_agent" });
    call.emit({ type: "ask_user", questionId: "ask-1", question: "q" });
    expect(manager.inject("call-1", { kind: "answer", questionId: "ask-1", allow: true, share: { 아무거나: "x" } })).toBe("share_not_allowed");
    expect(manager.inject("call-1", { kind: "answer", questionId: "ask-1", allow: false })).toBe("ok");
  });

  it("브리지가 내려가면 진행 중 통화는 user_hangup이 아니라 error로 끝난다", async () => {
    const { manager, telephony, sink } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    telephony.calls[0]!.emit({ type: "status", status: "in_call" });
    manager.shutdown();
    await manager.flush();
    expect(sink.types().at(-1)).toBe("ended:error");
    expect(telephony.calls[0]!.hungUp).toBe(true);
  });

  it("dial 실패 로그에 번호 전문이 없다", async () => {
    const logs: string[] = [];
    const clock = new FakeClock();
    const telephony = new MockTelephony();
    telephony.dial = () => Promise.reject(new Error("failed to reach +821012345678 and 010-1234-5678"));
    const manager = new CallManager({
      telephony,
      sink: new MemorySink(),
      clock,
      allowedCallNumbers: [SHOP_NUMBER],
      allowedHandoffNumbers: [],
      log: { info: (m) => logs.push(m), warn: (m) => logs.push(m), error: (m) => logs.push(m) },
    });
    await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    const all = logs.join("\n");
    expect(all).not.toContain("1012345678");
    expect(all).not.toContain("1234-5678");
    expect(all).toContain("5678");
  });

  it("모양이 틀린 사건은 seq를 쓰지 않는다", async () => {
    const { manager, telephony, sink } = setup();
    await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    const call = telephony.calls[0]!;
    call.emit({ type: "status", status: "ringing" });
    call.emit({ type: "line", side: "other", text: undefined as unknown as string });
    await manager.flush();
    expect(sink.types()).toEqual(["status:ringing", "ended:error"]);
    expect(sink.events.map((e) => e.seq)).toEqual([1, 2]);
  });
});

describe("재발신 없음", () => {
  it("같은 callRef가 다시 와도 새 전화를 걸지 않는다 (진행 중이든 끝났든)", async () => {
    const { manager, telephony, sink } = setup();
    expect(await manager.start({ to: SHOP_NUMBER, plan: makePlan() })).toEqual({ ok: true, duplicate: false });
    expect(await manager.start({ to: SHOP_NUMBER, plan: makePlan() })).toEqual({ ok: true, duplicate: true });
    telephony.calls[0]!.emit({ type: "ended", reason: "no_answer", durationSec: 0 });
    expect(await manager.start({ to: SHOP_NUMBER, plan: makePlan() })).toEqual({ ok: true, duplicate: true });
    await manager.flush();
    expect(telephony.calls).toHaveLength(1);
    expect(sink.types()).toEqual(["ended:no_answer"]);
  });

  it("dial이 실패하면 오류로 끝났다고 알리고 다시 걸지 않는다", async () => {
    const { manager, telephony, sink } = setup();
    telephony.failNextDial = true;
    expect(await manager.start({ to: SHOP_NUMBER, plan: makePlan() })).toEqual({ ok: true, duplicate: false });
    await manager.flush();
    expect(sink.types()).toEqual(["ended:error"]);
    expect(telephony.calls).toHaveLength(0);
    expect(await manager.start({ to: SHOP_NUMBER, plan: makePlan() })).toEqual({ ok: true, duplicate: true });
    expect(telephony.calls).toHaveLength(0);
  });
});
