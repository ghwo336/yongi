import { describe, expect, it } from "vitest";
import type { ConfirmCard } from "../api/card";
import type { ErrandView } from "../api/views";
import { ErrorResponseSchema } from "../api/route";
import { AppError } from "../errors/app-error";
import { ACTIVITY_KINDS, CHAT_REJECT_REASONS, CHAT_TEXT_MAX_CHARS, ChatEventSchema, chatTextLength, isChatTextTooLong, ChatHistoryItemSchema, ChatRejectReasonSchema, StoredChatEventSchema, UserMessageSchema } from "./chat";
import type { ChatEvent, ChatHistoryItem } from "./chat";

function roundTrip<T>(schema: { parse(v: unknown): T }, value: T): T {
  return schema.parse(JSON.parse(JSON.stringify(value)));
}

const card: ConfirmCard = {
  errandId: "e1",
  action: "pay",
  variant: "pay",
  say: "이대로 주문할까요?",
  lines: [{ label: "합계", value: "9,000원" }],
  notes: [{ icon: "shield", text: "한도 안이에요", chain: true }],
  primary: { label: "주문할래", action: { do: "confirm" } },
  consentToken: "tok",
  expiresAtMs: 1_700_000_000_000,
};
const { consentToken: _token, expiresAtMs: _expires, ...cardWithoutToken } = card;
const infoCard: ConfirmCard = { ...cardWithoutToken, action: "none", variant: "blocked" };

const errand: ErrandView = {
  id: "e1",
  kind: "order",
  status: "running",
  icon: "order",
  title: "김밥 주문",
  sub: "분식집",
  amount: "9,000원",
  statusTag: { label: "하는 중", tone: "accent" },
  struck: false,
  dayLabel: "오늘",
  live: { startedAtMs: 1_700_000_000_000, note: "가게가 받았어요" },
};

const samples: ChatEvent[] = [
  { type: "token", text: "안녕" },
  { type: "activity", kind: "web" },
  { type: "errand", errand },
  { type: "confirm_card", card },
  { type: "live_card", live: { errandId: "e1", state: "calling", icon: "phone", title: "전화 거는 중", callRef: "c1", transcript: [{ side: "yongi", text: "안녕하세요" }] } },
  { type: "suggestion", suggestion: { id: "s1", card: { ...cardWithoutToken, action: "none", variant: "suggest" } } },
  { type: "blocked", errandId: "e1", serviceId: "order-mock", code: "CHAIN_SERVICE_PERIOD_LIMIT", card: infoCard },
  { type: "result", errandId: "e1", text: "다녀왔어용", receipt: true },
  { type: "say", messageId: "m1", text: "전화 끝났어용", errandId: "e1" },
  { type: "rating", errandId: "e1", say: "어땠어요?", options: [{ label: "좋아요", action: { do: "rate", face: 3 } }] },
  { type: "done", messageId: "m1" },
];

describe("done (멈춤)", () => {
  it("멈추면 messageId 없이 stopped만 있다", () => {
    expect(roundTrip(ChatEventSchema, { type: "done", stopped: true })).toEqual({ type: "done", stopped: true });
  });
  it("messageId도 stopped도 없는 done은 거절", () => {
    expect(ChatEventSchema.safeParse({ type: "done" }).success).toBe(false);
    expect(ChatEventSchema.safeParse({ type: "done", stopped: false }).success).toBe(false);
  });
});

describe("말 거절 이유 코드 (DR-94)", () => {
  it("코드 집합은 too_long 하나, 상한은 2000자", () => {
    expect([...CHAT_REJECT_REASONS]).toEqual(["too_long"]);
    expect(CHAT_TEXT_MAX_CHARS).toBe(2000);
    expect(ChatRejectReasonSchema.safeParse("too_long").success).toBe(true);
    expect(ChatRejectReasonSchema.safeParse("other").success).toBe(false);
  });
  it("에러 응답은 reason을 싣고, 모르는 문자열도 통과한다 (앱이 아는 코드만 모양을 바꾼다)", () => {
    const body = { error: { code: "VALIDATION", message: "말이 너무 길다", field: "text", reason: "too_long" } };
    expect(ErrorResponseSchema.parse(body)).toEqual(body);
    expect(ErrorResponseSchema.safeParse({ error: { code: "VALIDATION", message: "x", reason: "future_code" } }).success).toBe(true);
    expect(ErrorResponseSchema.safeParse({ error: { code: "VALIDATION", message: "x" } }).success).toBe(true);
  });
  it("AppError는 reason을 가진다", () => {
    expect(new AppError("VALIDATION", "x", { field: "text", reason: "too_long" }).reason).toBe("too_long");
    expect(new AppError("VALIDATION", "x").reason).toBeUndefined();
  });
});

describe("내 말의 멈춤 표시 (DR-94)", () => {
  it("기록의 사용자 말은 stopped: true를 가질 수 있다 (false는 거절)", () => {
    const item = { eventId: "e1", atMs: 1, event: { type: "user", text: "알아봐 줘", clientMessageId: "c1", stopped: true } };
    expect(roundTrip(ChatHistoryItemSchema, item as ChatHistoryItem)).toEqual(item);
    expect(UserMessageSchema.safeParse({ type: "user", text: "a", stopped: false }).success).toBe(false);
    expect(UserMessageSchema.parse({ type: "user", text: "a" })).toEqual({ type: "user", text: "a" });
  });
});

describe("ChatEvent 왕복 (종류마다 하나)", () => {
  for (const sample of samples) {
    it(sample.type, () => expect(roundTrip(ChatEventSchema, sample)).toEqual(sample));
  }
  it("열한 종류를 다 덮었다", () => expect(new Set(samples.map((s) => s.type)).size).toBe(11));
  it("모르는 종류, 모르는 에러 코드는 거절", () => {
    expect(ChatEventSchema.safeParse({ type: "pay", amount: "1" }).success).toBe(false);
    expect(ChatEventSchema.safeParse({ type: "blocked", errandId: "e", code: "NOPE", card: infoCard }).success).toBe(false);
  });
});

describe("activity (DR-90, 저장하지 않는 사건)", () => {
  it("아는 kind마다 왕복한다", () => {
    for (const kind of ACTIVITY_KINDS) expect(roundTrip(ChatEventSchema, { type: "activity", kind })).toEqual({ type: "activity", kind });
  });
  it("모르는 kind는 thinking으로 받는다 (새 kind를 더해도 옛 앱이 깨지지 않게)", () => {
    expect(ChatEventSchema.parse({ type: "activity", kind: "future" })).toEqual({ type: "activity", kind: "thinking" });
  });
  it("저장하는 사건 목록(GET /chat/stream)에는 없다", () => {
    expect(StoredChatEventSchema.safeParse({ type: "activity", kind: "web" }).success).toBe(false);
  });
});

describe("error (첫 프레임 뒤의 실패, 저장하지 않는 사건)", () => {
  it("code와 함께 왕복하고, 모르는 code는 INTERNAL로 받는다", () => {
    expect(roundTrip(ChatEventSchema, { type: "error", code: "SERVICE_UNAVAILABLE" })).toEqual({ type: "error", code: "SERVICE_UNAVAILABLE" });
    expect(ChatEventSchema.parse({ type: "error", code: "FUTURE_CODE" })).toEqual({ type: "error", code: "INTERNAL" });
  });
  it("저장하는 사건 목록과 기록에는 없다", () => {
    expect(StoredChatEventSchema.safeParse({ type: "error", code: "INTERNAL" }).success).toBe(false);
    expect(ChatHistoryItemSchema.safeParse({ eventId: "1", atMs: 1, event: { type: "error", code: "INTERNAL" } }).success).toBe(false);
  });
});

describe("ChatHistoryItem", () => {
  it("저장하는 사건과 내 말풍선", () => {
    const items: ChatHistoryItem[] = [
      { eventId: "01", atMs: 1, event: { type: "user", text: "점심 시켜 줘", clientMessageId: "cm1" } },
      { eventId: "02", atMs: 2, event: { type: "user", text: "네 좋아요", via: "interject" } },
      { eventId: "03", atMs: 3, event: { type: "confirm_card", card } },
      { eventId: "04", atMs: 4, event: { type: "say", messageId: "03", text: "다녀왔어용" } },
    ];
    for (const item of items) expect(roundTrip(ChatHistoryItemSchema, item)).toEqual(item);
  });

  it("token, activity, done은 기록에 없다", () => {
    expect(ChatHistoryItemSchema.safeParse({ eventId: "1", atMs: 1, event: { type: "activity", kind: "web" } }).success).toBe(false);
    expect(ChatHistoryItemSchema.safeParse({ eventId: "1", atMs: 1, event: { type: "token", text: "a" } }).success).toBe(false);
    expect(ChatHistoryItemSchema.safeParse({ eventId: "1", atMs: 1, event: { type: "done", messageId: "m" } }).success).toBe(false);
  });
});

describe("선택지 질문 줄 (ask_card, DR-38)", () => {
  const ask: ChatEvent = {
    type: "ask_card",
    options: [{ id: "o0", title: "강남 화로", sub: "강남역 3번 출구 2분", button: { label: "강남 화로", action: { do: "send", text: "강남 화로" } } }],
  };

  it("저장되는 사건이고 기록에도 실린다 (심부름 id가 없다)", () => {
    expect(roundTrip(ChatEventSchema, ask)).toEqual(ask);
    const item: ChatHistoryItem = { eventId: "e1", atMs: 1, event: ask as ChatHistoryItem["event"] };
    expect(roundTrip(ChatHistoryItemSchema, item)).toEqual(item);
    expect(JSON.stringify(ask)).not.toContain("errandId");
  });

  it("선택지가 없는 줄이나 이름 없는 줄은 거절한다", () => {
    expect(ChatEventSchema.safeParse({ type: "ask_card", options: [] }).success).toBe(false);
    expect(ChatEventSchema.safeParse({ type: "ask_card", options: [{ id: "o0", title: "", button: { label: "x", action: { do: "send", text: "x" } } }] }).success).toBe(false);
  });
});

describe("chatTextLength: 코드 포인트로 센다", () => {
  it("이모지 한 개는 하나, 2000자 경계", () => {
    expect(chatTextLength("😀")).toBe(1);
    expect(chatTextLength("가나")).toBe(2);
    expect(isChatTextTooLong("😀".repeat(CHAT_TEXT_MAX_CHARS))).toBe(false); // UTF-16으로는 4000이지만 2000자다
    expect(isChatTextTooLong("😀".repeat(CHAT_TEXT_MAX_CHARS + 1))).toBe(true);
  });
});

describe("상대 물음 인용 카드 (peer_question, DR-102)", () => {
  const quote: ChatEvent = { type: "peer_question", questionId: "deal-1.1733700000000", peerName: "별용이", peerSpecies: "star", itemTitle: "에어팟 프로 2세대", text: "혹시 정품 영수증도 같이 주실 수 있나요?", status: "open" };

  it("저장되는 사건이고 기록에도 실린다", () => {
    expect(roundTrip(ChatEventSchema, quote)).toEqual(quote);
    expect(roundTrip(StoredChatEventSchema, quote as never)).toEqual(quote);
    const item: ChatHistoryItem = { eventId: "e1", atMs: 1, event: quote as ChatHistoryItem["event"] };
    expect(roundTrip(ChatHistoryItemSchema, item)).toEqual(item);
  });

  it("물음 상태 open, answered, closed (DR-105): 옛 저장 사건에는 없고 읽으면 open이 된다, 모르는 값은 거절", () => {
    for (const status of ["open", "answered", "closed"] as const) expect(ChatEventSchema.parse({ ...quote, status })).toMatchObject({ status });
    const { status: _omit, ...old } = quote as ChatEvent & { status: string };
    expect(ChatEventSchema.parse(old)).toMatchObject({ status: "open" });
    expect(ChatEventSchema.safeParse({ ...quote, status: "expired" }).success).toBe(false);
  });

  it("글은 300자까지, 이름과 questionId는 비어 있을 수 없다", () => {
    expect(ChatEventSchema.safeParse({ ...quote, text: "가".repeat(300) }).success).toBe(true);
    expect(ChatEventSchema.safeParse({ ...quote, text: "가".repeat(301) }).success).toBe(false);
    expect(ChatEventSchema.safeParse({ ...quote, peerName: "" }).success).toBe(false);
    expect(ChatEventSchema.safeParse({ ...quote, questionId: "" }).success).toBe(false);
    expect(ChatEventSchema.safeParse({ ...quote, peerSpecies: "cat" }).success).toBe(false);
  });

  it("내 답 말풍선은 replyTo를 가질 수 있다 (기록에서 인용 카드의 전했어요를 다시 그린다)", () => {
    expect(UserMessageSchema.parse({ type: "user", text: "네", replyTo: "deal-1.1" }).replyTo).toBe("deal-1.1");
    expect(UserMessageSchema.safeParse({ type: "user", text: "네", replyTo: "" }).success).toBe(false);
  });
});
