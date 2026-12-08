import { describe, expect, it } from "vitest";
import { MAX_ALL_DAY_DAYS, draftOf, normalizeCreateEvent, payloadFromStored, payloadHashOf, whenText } from "./calendar-event";

describe("일정 입력 검증과 정규화", () => {
  it("하루종일: 끝 날짜가 없으면 시작과 같다. 키 순서가 고정이라 같은 일정은 같은 해시", () => {
    const a = normalizeCreateEvent({ title: "웃기", allDay: true, startDate: "2026-12-12" });
    const b = normalizeCreateEvent({ startDate: "2026-12-12", allDay: true, title: "웃기", endDate: "2026-12-12" });
    expect(a).toEqual({ allDay: true, title: "웃기", startDate: "2026-12-12", endDate: "2026-12-12" });
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(payloadHashOf("create_event", a)).toBe(payloadHashOf("create_event", b));
    expect(payloadHashOf("create_event", a)).not.toBe(payloadHashOf("create_event", { ...a, title: "울기" }));
    expect(payloadHashOf("create_event", a)).not.toBe(payloadHashOf("other", a));
  });

  it("돈, 결제, 참석자 같은 알려지지 않은 칸은 모두 거절한다 (strict)", () => {
    const base = { title: "점심", allDay: true, startDate: "2026-12-12" };
    for (const extra of [{ amount: "1000" }, { price: 3 }, { money: 1 }, { payment: "card" }, { transfer: { to: "x" } }, { amountAokrw: "1" }, { attendees: ["a@b.test"] }, { description: "메모" }]) {
      expect(() => normalizeCreateEvent({ ...base, ...extra }), JSON.stringify(extra)).toThrowError(expect.objectContaining({ code: "VALIDATION" }));
    }
    expect(() => normalizeCreateEvent({ title: "점심", allDay: false, start: "2026-12-12T12:00", end: "2026-12-12T13:00", amount: "1" })).toThrowError(expect.objectContaining({ code: "VALIDATION" }));
  });

  it("없는 날짜와 시각, 거꾸로 된 기간, 너무 긴 기간, 줄바꿈 있는 제목, 빈 제목은 거절", () => {
    const bad: unknown[] = [
      { title: "x", allDay: true, startDate: "2026-02-30" },
      { title: "x", allDay: true, startDate: "2026-12-12", endDate: "2026-12-11" },
      { title: "x", allDay: true, startDate: "2026-12-01", endDate: "2026-12-" + String(1 + MAX_ALL_DAY_DAYS).padStart(2, "0") },
      { title: "x", allDay: false, start: "2026-12-12T25:00", end: "2026-12-12T26:00" },
      { title: "x", allDay: false, start: "2026-12-12T12:00", end: "2026-12-12T12:00" },
      { title: "x", allDay: false, start: "2026-12-12T12:00", end: "2026-12-20T12:00" },
      { title: "한 줄\n두 줄", allDay: true, startDate: "2026-12-12" },
      { title: "   ", allDay: true, startDate: "2026-12-12" },
      { title: "x".repeat(101), allDay: true, startDate: "2026-12-12" },
      { title: "x", startDate: "2026-12-12" },
    ];
    for (const input of bad) expect(() => normalizeCreateEvent(input), JSON.stringify(input)).toThrowError(expect.objectContaining({ code: "VALIDATION" }));
  });

  it("저장된 값은 다시 검사한다: 정규화 모양과 다르면 INTERNAL", () => {
    const ok = normalizeCreateEvent({ title: "웃기", allDay: true, startDate: "2026-12-12" });
    expect(payloadFromStored(JSON.parse(JSON.stringify(ok)))).toEqual(ok);
    expect(() => payloadFromStored({ ...ok, amount: "1" })).toThrowError(expect.objectContaining({ code: "INTERNAL" }));
    expect(() => payloadFromStored({ title: "웃기", allDay: true, startDate: "2026-12-12" })).toThrowError(expect.objectContaining({ code: "INTERNAL" }));
  });

  it("구글에 넣을 값: 종일 끝은 다음 날, 시각은 그대로, 일정 id는 쓰기 id에서", () => {
    const a = normalizeCreateEvent({ title: "웃기", allDay: true, startDate: "2026-12-12" });
    expect(draftOf("w", a)).toEqual({ writeId: "w", title: "웃기", when: { allDay: true, startDate: "2026-12-12", endDateExclusive: "2026-12-13" } });
    const month = normalizeCreateEvent({ title: "연말", allDay: true, startDate: "2026-12-30", endDate: "2026-12-31", location: "집" });
    expect(draftOf("w", month)).toMatchObject({ location: "집", when: { endDateExclusive: "2027-01-01" } });
    const t = normalizeCreateEvent({ title: "송년회", allDay: false, start: "2026-12-12T19:00", end: "2026-12-12T21:00" });
    expect(draftOf("w", t).when).toEqual({ allDay: false, start: "2026-12-12T19:00", end: "2026-12-12T21:00" });
  });

  it("카드의 언제 줄 (서버 글)", () => {
    expect(whenText(normalizeCreateEvent({ title: "웃기", allDay: true, startDate: "2026-12-12" }))).toBe("12월 12일 토요일 하루종일");
    expect(whenText(normalizeCreateEvent({ title: "휴가", allDay: true, startDate: "2026-12-12", endDate: "2026-12-14" }))).toBe("12월 12일 토요일 ~ 12월 14일 월요일 하루종일");
    expect(whenText(normalizeCreateEvent({ title: "송년회", allDay: false, start: "2026-12-12T19:00", end: "2026-12-12T21:00" }))).toBe("12월 12일 토요일 오후 7:00 ~ 오후 9:00");
    expect(whenText(normalizeCreateEvent({ title: "야간", allDay: false, start: "2026-12-12T23:00", end: "2026-12-13T01:00" }))).toBe("12월 12일 토요일 오후 11:00 ~ 12월 13일 일요일 오전 1:00");
  });
});
