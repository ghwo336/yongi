import { describe, expect, it } from "vitest";
import type { ConfirmCard } from "./card";
import {
  AnswerBodySchema,
  ChatMessageBodySchema,
  ConfirmBodySchema,
  ConfirmCompleteResponseSchema,
  ConfirmResponseSchema,
  ERRAND_ROUTES,
  ErrandsQuerySchema,
  PermsPrepareBodySchema,
} from "./routes-errands";
import type { ConfirmResponse } from "./routes-errands";
import { pathParamNames, routeKey } from "./route";
import type { RouteDef } from "./route";

function roundTrip<T>(schema: { parse(v: unknown): T }, value: T): T {
  return schema.parse(JSON.parse(JSON.stringify(value)));
}

const infoCard: ConfirmCard = { errandId: "e1", action: "none", variant: "blocked", say: "한도를 넘었어용", lines: [], notes: [] };
const errand = {
  id: "e1", kind: "order" as const, status: "done" as const, icon: "order" as const, title: "김밥", sub: "분식집",
  statusTag: { label: "다녀옴", tone: "muted" as const }, struck: false, dayLabel: "오늘",
};
const signStep = { sign: { mode: "request" as const, requestId: "r", title: "결제", expiresAtMs: 1 }, summary: [] };

describe("confirm 응답 (next 일곱 종류)", () => {
  const samples: ConfirmResponse[] = [
    { next: "sign", step: signStep },
    { next: "grant", serviceId: "order-mock" },
    { next: "call_started", callRef: "c1" },
    { next: "call_scheduled", atMs: 1_700_000_000_000 },
    { next: "blocked", code: "CHAIN_SERVICE_DISABLED", serviceId: "order-mock", card: infoCard },
    { next: "new_card", card: infoCard },
    { next: "done" },
  ];
  for (const s of samples) it(s.next, () => expect(roundTrip(ConfirmResponseSchema, s)).toEqual(s));
  it("blocked에 card가 없으면 거절 (스트림을 기다리지 않는다)", () => {
    expect(ConfirmResponseSchema.safeParse({ next: "blocked", code: "CHAIN_PAUSED" }).success).toBe(false);
    expect(ConfirmResponseSchema.safeParse({ next: "paid" }).success).toBe(false);
  });
  it("confirm 요청: 토큰 필수", () => {
    expect(roundTrip(ConfirmBodySchema, { consentToken: "t", shared: ["birth"] })).toEqual({ consentToken: "t", shared: ["birth"] });
    expect(ConfirmBodySchema.safeParse({ shared: [] }).success).toBe(false);
    expect(ConfirmBodySchema.safeParse({ consentToken: "" }).success).toBe(false);
  });
  it("complete 응답: errand 또는 다음 sign", () => {
    expect(roundTrip(ConfirmCompleteResponseSchema, { errand })).toEqual({ errand });
    expect(roundTrip(ConfirmCompleteResponseSchema, { next: "sign", step: signStep })).toEqual({ next: "sign", step: signStep });
  });
});

describe("대화와 심부름 요청", () => {
  it("메시지 본문", () => {
    const body = { text: "점심 시켜 줘", clientMessageId: "cm1", contextErrandId: "e1" };
    expect(roundTrip(ChatMessageBodySchema, body)).toEqual(body);
    expect(ChatMessageBodySchema.safeParse({ text: "", clientMessageId: "x" }).success).toBe(false);
    expect(ChatMessageBodySchema.parse({ text: "네", clientMessageId: "x", replyTo: "deal-1.1" }).replyTo).toBe("deal-1.1");
    expect(ChatMessageBodySchema.safeParse({ text: "네", clientMessageId: "x", replyTo: "" }).success).toBe(false);
  });
  it("answer: optionId 또는 text", () => {
    expect(roundTrip(AnswerBodySchema, { optionId: "a" })).toEqual({ optionId: "a" });
    expect(roundTrip(AnswerBodySchema, { text: "토요일" })).toEqual({ text: "토요일" });
    expect(roundTrip(AnswerBodySchema, { optionId: "allow", questionId: "q-2" })).toEqual({ optionId: "allow", questionId: "q-2" });
    expect(roundTrip(AnswerBodySchema, { optionId: "t1", seatClass: "특실" })).toEqual({ optionId: "t1", seatClass: "특실" });
    expect(AnswerBodySchema.safeParse({ optionId: "t1", seatClass: "" }).success).toBe(false);
    expect(AnswerBodySchema.safeParse({ optionId: "t1", seatClass: "가".repeat(21) }).success).toBe(false);
    expect(roundTrip(AnswerBodySchema, { optionId: "s1", slot: "19:00" })).toEqual({ optionId: "s1", slot: "19:00" });
    expect(AnswerBodySchema.safeParse({ optionId: "s1", slot: "" }).success).toBe(false);
    expect(AnswerBodySchema.safeParse({ optionId: "s1", slot: "가".repeat(21) }).success).toBe(false);
    expect(AnswerBodySchema.safeParse({}).success).toBe(false);
  });
  it("내역 탭", () => {
    expect(roundTrip(ErrandsQuerySchema, { tab: "failed", cursor: "c" })).toEqual({ tab: "failed", cursor: "c" });
    expect(ErrandsQuerySchema.safeParse({ tab: "cancelled" }).success).toBe(false);
  });
  it("평가는 1~3", () => {
    expect(ERRAND_ROUTES.errandsRate.body.safeParse({ face: 3 }).success).toBe(true);
    expect(ERRAND_ROUTES.errandsRate.body.safeParse({ face: 4 }).success).toBe(false);
  });
  it("대화 경로는 SSE, 기록은 JSON", () => {
    expect("sse" in ERRAND_ROUTES.chatMessages.response).toBe(true);
    expect("sse" in ERRAND_ROUTES.chatStream.response).toBe(true);
    const history = { messages: [{ eventId: "1", atMs: 1, event: { type: "user" as const, text: "안녕" } }], nextCursor: "c" };
    expect(roundTrip(ERRAND_ROUTES.chatHistory.response.schema, history)).toEqual(history);
    // 모르는 사건 하나가 기록 전체를 깨지 않는다 (그 원소만 버린다)
    const mixed = { messages: [history.messages[0], { eventId: "2", atMs: 2, event: { type: "from_the_future", x: 1 } }, { nonsense: true }] };
    expect(ERRAND_ROUTES.chatHistory.response.schema.parse(mixed).messages).toEqual(history.messages);
  });
  it("권한 경로의 serviceId는 ServiceId 열거형만 (global, pause 불가)", () => {
    const params = ERRAND_ROUTES.permsGet.params;
    expect(params.safeParse({ serviceId: "order-mock" }).success).toBe(true);
    expect(params.safeParse({ serviceId: "global" }).success).toBe(false);
    expect(params.safeParse({ serviceId: "pause" }).success).toBe(false);
    expect(ERRAND_ROUTES.permsPrepare.params.safeParse({ serviceId: "pause" }).success).toBe(false);
    expect(ERRAND_ROUTES.permsComplete.params.safeParse({ serviceId: "global" }).success).toBe(false);
  });
  it("chat/stream은 저장되는 사건만 싣는다 (token, done 없음)", () => {
    const stream = ERRAND_ROUTES.chatStream.response.sse;
    expect(stream.safeParse({ type: "say", messageId: "m", text: "안녕" }).success).toBe(true);
    expect(stream.safeParse({ type: "token", text: "a" }).success).toBe(false);
    expect(stream.safeParse({ type: "done", messageId: "m" }).success).toBe(false);
    expect(ERRAND_ROUTES.chatMessages.response.sse.safeParse({ type: "token", text: "a" }).success).toBe(true);
    expect(ERRAND_ROUTES.chatMessages.response.sse.safeParse({ type: "activity", kind: "notes" }).success).toBe(true);
    expect(ERRAND_ROUTES.chatMessages.response.sse.safeParse({ type: "done", stopped: true }).success).toBe(true);
    expect(stream.safeParse({ type: "activity", kind: "notes" }).success).toBe(false);
  });
  it("상세 응답", () => {
    const res = { errand, cancellable: true, call: { transcript: [{ side: "other" as const, text: "네" }] } };
    expect(roundTrip(ERRAND_ROUTES.errandsGet.response.schema, res)).toEqual(res);
  });
});

describe("권한 요청: 금액은 aokrw 10진 문자열", () => {
  it("prepare 본문", () => {
    const body = { enabled: true, perTxCap: "50000000000000000000000", periodLimit: "100000000000000000000000", windowSec: 604_800, expiresAtMs: 1_800_000_000_000 };
    expect(roundTrip(PermsPrepareBodySchema, body)).toEqual(body);
    expect(roundTrip(PermsPrepareBodySchema, { enabled: false })).toEqual({ enabled: false });
    expect(PermsPrepareBodySchema.safeParse({ perTxCap: 50000 }).success).toBe(false);
    expect(PermsPrepareBodySchema.safeParse({ periodLimit: "5.5" }).success).toBe(false);
    expect(ERRAND_ROUTES.permsGlobalPrepare.body.safeParse({ perTxLimit: "-1" }).success).toBe(false);
  });
  it("멈춤", () => {
    expect(ERRAND_ROUTES.permsPausePrepare.body.safeParse({ paused: "yes" }).success).toBe(false);
    const res = { paused: { chain: false, server: true } };
    expect(roundTrip(ERRAND_ROUTES.permsPauseCancel.response.schema, res)).toEqual(res);
  });
  it("통화 넘기기 응답은 CallStatus", () => {
    expect(ERRAND_ROUTES.callsHandoff.response.schema.safeParse({ status: "handoff" }).success).toBe(true);
    expect(ERRAND_ROUTES.callsHandoff.response.schema.safeParse({ status: "busy" }).success).toBe(false);
  });
});

describe("심부름 경로 목록 (api.md)", () => {
  const defs: RouteDef[] = Object.values(ERRAND_ROUTES);
  it("서른일곱 경로", () => {
    expect(defs.map(routeKey).sort()).toEqual(
      [
        "api POST /chat/messages", "api POST /chat/messages/:clientMessageId/stop", "api POST /chat/photos", "api GET /chat/photos/:id", "api GET /chat/stream", "api GET /chat/history", "api GET /errands", "api GET /errands/stats",
        "api GET /errands/:id", "api POST /errands/:id/confirm", "api POST /errands/:id/confirm/complete", "api POST /errands/:id/decline",
        "api POST /errands/:id/cancel/prepare", "api POST /errands/:id/cancel", "api POST /errands/:id/rate", "api POST /errands/:id/resume",
        "api POST /errands/:id/answer", "api GET /errands/:id/options/:optionId", "api GET /errands/:id/order-options", "api POST /errands/:id/order-options", "api GET /perms/:serviceId", "api GET /perms", "api POST /perms/:serviceId/prepare",
        "api POST /perms/:serviceId/complete", "api POST /perms/global/prepare", "api POST /perms/global/complete",
        "api POST /perms/pause/prepare", "api POST /perms/pause/complete", "api POST /perms/pause/cancel",
        "api POST /calls/:callRef/interject", "api POST /calls/:callRef/hangup", "api POST /calls/:callRef/handoff",
        "api GET /suggestions", "api POST /suggestions/:id/accept", "api POST /suggestions/:id/dismiss",
        "api POST /subscriptions/:id/cancel/prepare", "api POST /subscriptions/:id/cancel",
      ].sort(),
    );
    expect(defs).toHaveLength(37);
  });
  it("전부 세션 인증, 동적 칸마다 params", () => {
    for (const d of defs) {
      expect(d.auth).toBe("session");
      if (pathParamNames(d.path).length > 0) expect(d.params).toBeDefined();
    }
  });
});

describe("구독 그만두기 (확인 카드 뒤에만)", () => {
  it("준비는 카드를, 그만두기는 확인 토큰을 받고 구독 모양을 돌려준다 (금액 칸 없음)", () => {
    expect(ERRAND_ROUTES.subscriptionsCancelPrepare.path).toBe("/subscriptions/:id/cancel/prepare");
    expect(pathParamNames(ERRAND_ROUTES.subscriptionsCancel.path)).toEqual(["id"]);
    expect(roundTrip(ERRAND_ROUTES.subscriptionsCancelPrepare.response.schema, { card: { ...infoCard, action: "cancel" as const } }).card.action).toBe("cancel");
    expect(ERRAND_ROUTES.subscriptionsCancel.body.safeParse({}).success).toBe(false);
    expect(ERRAND_ROUTES.subscriptionsCancel.body.safeParse({ consentToken: "t" }).success).toBe(true);
    const view = { id: "s1", serviceId: "subscription-mock", status: "ended" as const, nextAtMs: null, remaining: null, label: "커피" };
    expect(roundTrip(ERRAND_ROUTES.subscriptionsCancel.response.schema, view)).toEqual(view);
  });
});

describe("후보 세부 시트 경로 (DR-63)", () => {
  it("GET /errands/:id/options/:optionId, 칸 둘", () => {
    expect(ERRAND_ROUTES.errandsOptionDetail.method).toBe("GET");
    expect(pathParamNames(ERRAND_ROUTES.errandsOptionDetail.path)).toEqual(["id", "optionId"]);
    expect(ERRAND_ROUTES.errandsOptionDetail.params.safeParse({ id: "e1", optionId: "" }).success).toBe(false);
  });
});

describe("주문 옵션 바꾸기 길 (DR-70)", () => {
  it("읽기는 GET, 담기는 POST, 본문은 옵션 id 목록(10개, 빈 id 없음)", () => {
    expect(ERRAND_ROUTES.errandsOrderOptions.method).toBe("GET");
    expect(ERRAND_ROUTES.errandsOrderOptionsSet.method).toBe("POST");
    expect(ERRAND_ROUTES.errandsOrderOptionsSet.path).toBe("/errands/:id/order-options");
    const body = ERRAND_ROUTES.errandsOrderOptionsSet.body;
    expect(body.safeParse({ optionIds: [] }).success).toBe(true);
    expect(body.safeParse({ optionIds: ["a", "b"] }).success).toBe(true);
    expect(body.safeParse({ optionIds: [""] }).success).toBe(false);
    expect(body.safeParse({ optionIds: Array.from({ length: 11 }, (_, i) => "o" + String(i)) }).success).toBe(false);
    expect(body.safeParse({}).success).toBe(false);
  });
});
