import { describe, expect, it } from "vitest";
import { API_ROUTES } from "../api/routes";
import { CardActionSchema } from "../api/card";
import { AppErrorCode } from "../errors/codes";
import { ChatEventSchema, ChatHistoryItemSchema, StoredChatEventSchema } from "./chat";
import { ConnectCardSchema, WriteCardSchema, WriteConfirmResponseSchema, WriteResultSchema } from "./write";

const card = {
  writeId: "w1",
  consentToken: "tok",
  expiresAtMs: 1_700_000_000_000,
  service: { id: "google-calendar", icon: "calendar" as const, label: "구글 캘린더에 만들기" },
  action: "create_event" as const,
  say: "이 일정 만들까용?",
  fields: [{ label: "언제", value: "12월 12일 하루종일" }],
  foot: "내 구글 캘린더에 들어가요",
};
const rt = <T,>(schema: { parse(v: unknown): T }, v: unknown): T => schema.parse(JSON.parse(JSON.stringify(v)));

describe("쓰기 카드 사건 (write_card, write_result)", () => {
  it("저장되는 사건이고 기록에도 실린다", () => {
    const e = { type: "write_card" as const, card };
    expect(rt(ChatEventSchema, e)).toEqual(e);
    expect(rt(StoredChatEventSchema, e)).toEqual(e);
    const r = { type: "write_result" as const, result: { writeId: "w1", state: "sent" as const, atMs: 1 } };
    expect(rt(ChatEventSchema, r)).toEqual(r);
    expect(rt(ChatHistoryItemSchema, { eventId: "e1", atMs: 1, event: r })).toEqual({ eventId: "e1", atMs: 1, event: r });
  });
  it("돈 칸이 없고 모르는 행동과 받는 사람 11명은 거절한다", () => {
    expect(Object.keys(WriteCardSchema.shape).join(",")).not.toMatch(/amount|price|money|won/i);
    expect(WriteCardSchema.safeParse({ ...card, action: "send_mail" }).success).toBe(false);
    const many = Array.from({ length: 11 }, (_, i) => ({ name: "n" + String(i), address: "a" + String(i) + "@x.test", said: true }));
    expect(WriteCardSchema.safeParse({ ...card, recipients: many }).success).toBe(false);
    expect(WriteCardSchema.safeParse({ ...card, recipients: many.slice(0, 10) }).success).toBe(true);
  });
  it("결과 상태는 sent, failed, unknown만 저장하고 응답에는 executing도 있다", () => {
    for (const state of ["sent", "failed", "unknown"]) expect(WriteResultSchema.safeParse({ writeId: "w", state, atMs: 1 }).success).toBe(true);
    expect(WriteResultSchema.safeParse({ writeId: "w", state: "executing", atMs: 1 }).success).toBe(false);
    expect(WriteConfirmResponseSchema.safeParse({ writeId: "w", state: "executing" }).success).toBe(true);
  });
  it("확인과 거절 경로, 카드 버튼 동작, 오류 코드", () => {
    expect(API_ROUTES.writesConfirm).toMatchObject({ method: "POST", path: "/writes/:writeId/confirm" });
    expect(API_ROUTES.writesConfirm.body.safeParse({ consentToken: "t", payload: {} }).data).toEqual({ consentToken: "t" });
    expect(API_ROUTES.writesDecline.response).toEqual({ status: 204 });
    expect(CardActionSchema.safeParse({ do: "write_confirm" }).success).toBe(true);
    expect(CardActionSchema.safeParse({ do: "write_decline", reason: "edit" }).success).toBe(true);
    expect(CardActionSchema.safeParse({ do: "connect", serviceId: "google-calendar", level: "read_write" }).success).toBe(true);
    expect(AppErrorCode.safeParse("TOO_MANY_RECIPIENTS").success).toBe(true);
  });
});

describe("연결 카드 사건 (connect_card, 권한 더 주기)", () => {
  const connect = {
    cardId: "c1", reason: "scope" as const, serviceId: "google-calendar", say: "일정을 만들려면 구글 캘린더에 권한이 더 필요해용.",
    lines: [{ label: "더 받는 권한", value: "일정 만들기 (쓸 때마다 물어봐요)" }], primaryLabel: "권한 더 주기", secondaryLabel: "다음에", level: "read_write" as const,
  };
  it("저장되는 사건이고 기록에도 실린다. 이유는 네 가지만", () => {
    const e = { type: "connect_card" as const, card: connect };
    expect(rt(StoredChatEventSchema, e)).toEqual(e);
    expect(rt(ChatHistoryItemSchema, { eventId: "e1", atMs: 1, event: e }).event).toEqual(e);
    expect(ConnectCardSchema.safeParse({ ...connect, reason: "other" }).success).toBe(false);
  });
});
