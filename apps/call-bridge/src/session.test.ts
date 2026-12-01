import { describe, expect, it } from "vitest";
import { silentLogger } from "./log";
import { CallSession } from "./session";
import { FakeClock, makePlan } from "../test/helpers";

describe("CallSession 오류 처리", () => {
  it("내보내는 쪽(out)이 던져도 onDraft, 타이머 밖으로 던지지 않고 통화를 끝낸 것으로 본다", () => {
    const clock = new FakeClock();
    const session = new CallSession(
      makePlan({ limits: { maxDurationSec: 5, maxHoldSec: 10, maxDigits: 1 } }),
      clock,
      () => {
        throw new Error("sink exploded");
      },
      silentLogger,
    );
    expect(() => session.onDraft({ type: "status", status: "ringing" })).not.toThrow();
    expect(session.isEnded).toBe(true);
    expect(() => clock.advance(60_000)).not.toThrow();
    expect(session.shareableNow).toEqual({});
  });

  it("끝난 뒤에는 포트 사건을 모두 버린다", () => {
    const out: string[] = [];
    const session = new CallSession(makePlan(), new FakeClock(), (e) => out.push(e.type), silentLogger);
    session.onDraft({ type: "ended", reason: "no_answer", durationSec: 0 });
    session.onDraft({ type: "status", status: "in_call" });
    expect(out).toEqual(["ended"]);
  });

  it("넘기기 두 번째 다리는 세션에서도 넘기기 번호 목록을 다시 확인한다", () => {
    const handoffs: string[] = [];
    const leg = { speak: () => undefined, hangup: () => undefined, interject: () => undefined, answerAsk: () => undefined, handoff: (to: string) => void handoffs.push(to) };
    const plan = makePlan({ mode: "support", handoffTo: "+821099998888" });
    const refused = new CallSession(plan, new FakeClock(), () => undefined, silentLogger, []);
    refused.attach(leg);
    expect(refused.requestHandoff()).toBe(false);
    const ok = new CallSession(plan, new FakeClock(), () => undefined, silentLogger, ["+821099998888"]);
    ok.attach(leg);
    expect(ok.requestHandoff()).toBe(true);
    expect(handoffs).toEqual(["+821099998888"]);
  });
});
