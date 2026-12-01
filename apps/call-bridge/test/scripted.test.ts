import { CallEventSchema } from "@yongi/shared";
import { describe, expect, it } from "vitest";
import { silentLogger } from "../src/log";
import { CallManager } from "../src/manager";
import { SCENE_TEXT_MISSING } from "../src/phrases";
import { BUNDLED_SCENES, SHOP_NO_ANSWER, sceneHasMissingText, type Scene } from "../src/telephony/scenes";
import { ScriptedTelephony } from "../src/telephony/scripted";
import { FakeClock, FIRST_LINE, MemorySink, makePlan, SHOP_NUMBER, USER_NUMBER } from "./helpers";

/** 시험용 장면. 글은 시험 표시일 뿐 위키 대본이 아니다. */
const FIXTURE_SHOP: Scene = {
  id: "fixture-shop",
  mode: "shop",
  steps: [
    { afterMs: 0, kind: "status", status: "dialing" },
    { afterMs: 1000, kind: "status", status: "ringing" },
    { afterMs: 1000, kind: "status", status: "in_call" },
    { afterMs: 500, kind: "other", text: "(시험) 받는 쪽 말" },
    { afterMs: 500, kind: "yongi_question", index: 0 },
    { afterMs: 500, kind: "record_answer", index: 0, answer: "(시험) 답" },
    { afterMs: 500, kind: "status", status: "wrapping_up" },
    { afterMs: 500, kind: "end", reason: "completed" },
  ],
};
const FIXTURE_REFUND: Scene = {
  id: "fixture-refund",
  mode: "support",
  steps: [
    { afterMs: 0, kind: "status", status: "dialing" },
    { afterMs: 1000, kind: "status", status: "ivr" },
    { afterMs: 500, kind: "dtmf", digits: "2" },
    { afterMs: 500, kind: "status", status: "on_hold" },
    { afterMs: 1000, kind: "status", status: "with_agent" },
    { afterMs: 500, kind: "ask_user", id: "scene-ask-1", question: "(시험) 질문", shareKey: "생년월일" },
    { afterMs: 0, kind: "await_answer" },
    { afterMs: 500, kind: "record_answer", index: 0, answer: "(시험) 답" },
    { afterMs: 500, kind: "end", reason: "completed" },
  ],
};

function setup(scene: Scene) {
  const clock = new FakeClock();
  const sink = new MemorySink();
  const manager = new CallManager({
    telephony: new ScriptedTelephony(clock, () => scene),
    sink,
    clock,
    allowedCallNumbers: [SHOP_NUMBER], allowedHandoffNumbers: [USER_NUMBER],
    log: silentLogger,
  });
  return { clock, sink, manager };
}

describe("연출 모드 장면", () => {
  it("가게 장면은 스키마가 맞는 CallEvent를 순서대로 흘린다, 첫 용이 줄은 고정 첫마디", async () => {
    const { clock, sink, manager } = setup(FIXTURE_SHOP);
    await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    clock.advance(10_000);
    await manager.flush();
    expect(sink.types()).toEqual([
      "status:dialing",
      "status:ringing",
      "status:in_call",
      "line", // 첫마디 고지
      "line",
      "line",
      "answer",
      "status:wrapping_up",
      "ended:completed",
    ]);
    expect(sink.events.map((e) => e.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    for (const e of sink.events) expect(CallEventSchema.safeParse(e).success).toBe(true);
    expect(sink.events[3]).toMatchObject({ type: "line", side: "yongi", text: FIRST_LINE });
    expect(sink.events[4]).toMatchObject({ side: "other" });
    expect(sink.events[5]).toMatchObject({ side: "yongi", text: "시험 질문" }); // 계획의 질문 글
    expect(sink.events[6]).toMatchObject({ questionId: "q1" });
    expect(sink.events.at(-1)).toMatchObject({ durationSec: 2 });
  });

  it("시각은 장면의 간격대로 흐른다 (시계를 흘리기 전에는 첫 사건뿐)", async () => {
    const { clock, sink, manager } = setup(FIXTURE_SHOP);
    await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    clock.advance(0);
    await manager.flush();
    expect(sink.types()).toEqual(["status:dialing"]);
    clock.advance(1000);
    await manager.flush();
    expect(sink.types()).toEqual(["status:dialing", "status:ringing"]);
  });

  it("고객센터 장면: 번호 누르기, 대기, 상담원, 질문 카드에서 멈췄다가 답이 오면 이어 간다", async () => {
    const { clock, sink, manager } = setup(FIXTURE_REFUND);
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ mode: "support" }) });
    clock.advance(20_000);
    await manager.flush();
    expect(sink.types()).toEqual(["status:dialing", "status:ivr", "dtmf", "status:on_hold", "status:with_agent", "line", "ask_user"]);
    expect(manager.inject("call-1", { kind: "answer", questionId: "scene-ask-1", allow: true, share: { 생년월일: "시험" } })).toBe("ok");
    clock.advance(5_000);
    await manager.flush();
    expect(sink.types().slice(-3)).toEqual(["answer", "status:wrapping_up", "ended:completed"]);
    for (const e of sink.events) expect(CallEventSchema.safeParse(e).success).toBe(true);
  });

  it("질문 카드에 허락하지 않으면 답 기록 없이 마무리한다", async () => {
    const { clock, sink, manager } = setup(FIXTURE_REFUND);
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ mode: "support" }) });
    clock.advance(20_000);
    manager.inject("call-1", { kind: "answer", questionId: "scene-ask-1", allow: false });
    clock.advance(5_000);
    await manager.flush();
    expect(sink.types()).not.toContain("answer");
    expect(sink.types().at(-1)).toBe("ended:completed");
  });

  it("사용자가 끊으면 남은 장면은 재생하지 않는다", async () => {
    const { clock, sink, manager } = setup(FIXTURE_SHOP);
    await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    clock.advance(2000);
    manager.hangup("call-1");
    clock.advance(20_000);
    await manager.flush();
    expect(sink.types().at(-1)).toBe("ended:user_hangup");
    expect(sink.types().filter((t) => t.startsWith("ended"))).toHaveLength(1);
  });

  it("장면 중에도 통화 상한이 코드로 끊는다", async () => {
    const long: Scene = {
      id: "fixture-long",
      mode: "shop",
      steps: [
        { afterMs: 0, kind: "status", status: "in_call" },
        { afterMs: 100_000, kind: "other", text: "(시험) 긴 침묵 뒤" },
      ],
    };
    const { clock, sink, manager } = setup(long);
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ limits: { maxDurationSec: 3, maxHoldSec: 10, maxDigits: 3 } }) });
    clock.advance(10_000);
    await manager.flush();
    expect(sink.types().at(-1)).toBe("ended:max_duration");
  });

  it("장면의 번호 누르기도 maxDigits를 넘으면 누르지 않고 끊는다 (포트 문)", async () => {
    const digits: Scene = {
      id: "fixture-digits",
      mode: "support",
      steps: [
        { afterMs: 0, kind: "status", status: "ivr" },
        { afterMs: 100, kind: "dtmf", digits: "1" },
        { afterMs: 100, kind: "dtmf", digits: "2" },
        { afterMs: 100, kind: "dtmf", digits: "3" },
      ],
    };
    const { clock, sink, manager } = setup(digits);
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ mode: "support", limits: { maxDurationSec: 900, maxHoldSec: 100, maxDigits: 2 } }) });
    clock.advance(5000);
    await manager.flush();
    expect(sink.types()).toEqual(["status:ivr", "dtmf", "dtmf", "status:wrapping_up", "ended:ivr_stuck"]);
  });

  it("고지 전에 용이가 말하는 장면 줄은 포트가 보내지 않는다 (받는 쪽 줄은 간다)", async () => {
    const early: Scene = {
      id: "fixture-early",
      mode: "shop",
      steps: [
        { afterMs: 0, kind: "status", status: "ringing" },
        { afterMs: 100, kind: "yongi_question", index: 0 },
        { afterMs: 100, kind: "other", text: "(시험) 여보세요" },
        { afterMs: 100, kind: "status", status: "in_call" },
        { afterMs: 100, kind: "yongi_question", index: 0 },
      ],
    };
    const { clock, sink, manager } = setup(early);
    await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    clock.advance(1000);
    await manager.flush();
    expect(sink.types()).toEqual(["status:ringing", "line", "status:in_call", "line", "line"]);
    expect(sink.events.map((e) => (e.type === "line" ? e.side : "-"))).toEqual(["-", "other", "-", "yongi", "yongi"]);
    expect(sink.events[3]).toMatchObject({ text: FIRST_LINE });
  });

  it("안 받음 장면(글 없음)은 그대로 재생된다", async () => {
    const { clock, sink, manager } = setup(SHOP_NO_ANSWER);
    await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    clock.advance(20_000);
    await manager.flush();
    expect(sink.types()).toEqual(["status:dialing", "status:ringing", "ended:no_answer"]);
    expect(sink.events.at(-1)).toMatchObject({ durationSec: 0 });
  });

  it("넘기기는 handoff 상태 뒤 handed_off로 끝난다 (장면 무관)", async () => {
    const { clock, sink, manager } = setup(FIXTURE_REFUND);
    await manager.start({ to: SHOP_NUMBER, plan: makePlan({ mode: "support", handoffTo: USER_NUMBER }) });
    clock.advance(4000);
    expect(manager.requestHandoff("call-1")).toBe("ok");
    clock.advance(20_000);
    await manager.flush();
    expect(sink.types().slice(-2)).toEqual(["status:handoff", "ended:handed_off"]);
  });
});

describe("위키에 없는 장면 글", () => {
  it("대본이 없는 기본 장면은 재생을 거절하고 오류로 끝낸다 (글을 지어내지 않는다)", async () => {
    const missing = BUNDLED_SCENES.filter(sceneHasMissingText).map((s) => s.id);
    expect(missing).toEqual(["shop-inquiry", "refund-support"]);
    const clock = new FakeClock();
    const sink = new MemorySink();
    const manager = new CallManager({
      telephony: new ScriptedTelephony(clock),
      sink,
      clock,
      allowedCallNumbers: [SHOP_NUMBER], allowedHandoffNumbers: [],
      log: silentLogger,
    });
    await manager.start({ to: SHOP_NUMBER, plan: makePlan() });
    await manager.flush();
    expect(sink.types()).toEqual(["ended:error"]);
    expect(JSON.stringify(sink.events)).not.toContain(SCENE_TEXT_MISSING);
  });
});
