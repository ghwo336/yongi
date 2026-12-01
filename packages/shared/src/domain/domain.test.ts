import { describe, expect, it } from "vitest";
import {
  CallEndReason,
  CallStatus,
  ErrandEventType,
  ErrandKind,
  ErrandStatus,
  ICON_NAMES,
  PRE_MONEY_STATUSES,
  ServiceId,
  Species,
  WakeStepId,
} from "./index";

describe("열거형은 위키 이름 그대로", () => {
  it("심부름 상태 열 개", () => {
    expect(ErrandStatus.options).toEqual([
      "draft", "needs_info", "planning", "awaiting_confirm", "running",
      "waiting_external", "done", "blocked", "failed", "cancelled",
    ]);
  });

  it("돈 나가기 전 상태는 모두 심부름 상태다", () => {
    for (const s of PRE_MONEY_STATUSES) expect(ErrandStatus.safeParse(s).success).toBe(true);
  });

  it("심부름 종류에 중고가 있다 (Y-17)", () => {
    expect(ErrandKind.options).toContain("sell");
    expect(ErrandKind.options).toContain("buy");
  });

  it("사건 이름 스물하나, 중복 없음", () => {
    expect(ErrandEventType.options).toHaveLength(21);
    expect(new Set(ErrandEventType.options).size).toBe(21);
  });

  it("종, 서비스, 깨우기 단계, 통화", () => {
    expect(Species.options).toEqual(["forest", "water", "flower", "star"]);
    expect(ServiceId.options).toContain("market");
    expect(WakeStepId.options).toEqual(["register", "transferLimit", "enroll"]);
    expect(CallStatus.options).toContain("ended");
    expect(CallEndReason.options).toHaveLength(11);
  });

  it("아이콘 이름은 겹치지 않고 메뉴바 네 개가 있다", () => {
    expect(new Set(ICON_NAMES).size).toBe(ICON_NAMES.length);
    for (const name of ["chat", "errands", "shield", "me"]) expect(ICON_NAMES).toContain(name);
  });
});
