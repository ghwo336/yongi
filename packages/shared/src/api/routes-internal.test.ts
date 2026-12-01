import { describe, expect, it } from "vitest";
import { AdminNumberSchema, CallInjectSchema, CallPlanSchema, CallStartBodySchema, MockSwitchesSchema } from "./internal";
import type { AdminNumber, CallInject, CallPlan, MockSwitches } from "./internal";
import { INTERNAL_ROUTES } from "./routes-internal";
import { pathParamNames, routeKey } from "./route";
import type { RouteDef } from "./route";

function roundTrip<T>(schema: { parse(v: unknown): T }, value: T): T {
  return schema.parse(JSON.parse(JSON.stringify(value)));
}

const plan: CallPlan = {
  callRef: "call-1",
  purpose: "콜키지 가능 여부와 비용 묻기",
  questions: [{ id: "q1", text: "콜키지 되나요?" }],
  shareable: { reservationName: "홍" },
  userDisplayName: "호재",
  yongiName: "꽃용이",
  firstLine: "안녕하세요, 호재 님 대신 전화드린 AI 비서 꽃용이예요. 콜키지가 되는지 여쭤볼게요.",
  ivrHints: ["환불은 2번"],
  limits: { maxDurationSec: 180, maxHoldSec: 600, maxDigits: 10 },
  mode: "shop",
  handoffTo: "+821012345678",
};

describe("내부 API 본문", () => {
  it("CallPlan 왕복", () => {
    expect(roundTrip(CallPlanSchema, plan)).toEqual(plan);
    const { handoffTo: _h, ivrHints: _i, ...minimal } = plan;
    expect(roundTrip(CallPlanSchema, minimal)).toEqual(minimal);
  });

  it("CallPlan: 첫마디가 비면, 번호 형식이 틀리면 거절", () => {
    expect(CallPlanSchema.safeParse({ ...plan, firstLine: "" }).success).toBe(false);
    expect(CallPlanSchema.safeParse({ ...plan, handoffTo: "010-1234-5678" }).success).toBe(false);
    expect(CallPlanSchema.safeParse({ ...plan, limits: { ...plan.limits, maxDurationSec: 0 } }).success).toBe(false);
  });

  it("POST /calls 본문 왕복, 번호는 E.164", () => {
    const body = { to: "+8221234567", plan };
    expect(roundTrip(CallStartBodySchema, body)).toEqual(body);
    expect(CallStartBodySchema.safeParse({ to: "02-123-4567", plan }).success).toBe(false);
  });

  it("CallInject 왕복 (종류마다 하나)", () => {
    const samples: CallInject[] = [
      { kind: "interject", text: "그럼 토요일로요" },
      { kind: "answer", questionId: "q1", allow: true, share: { birth: "1990-01-01" } },
      { kind: "answer", questionId: "q2", allow: false },
    ];
    for (const s of samples) expect(roundTrip(CallInjectSchema, s)).toEqual(s);
    expect(CallInjectSchema.safeParse({ kind: "interject", text: "" }).success).toBe(false);
    expect(CallInjectSchema.safeParse({ kind: "dial", number: "1" }).success).toBe(false);
  });
});

describe("내부 경로 (api.md 내부 API 표)", () => {
  const defs: RouteDef[] = Object.values(INTERNAL_ROUTES);
  it("다섯 경로", () => {
    expect(defs.map(routeKey).sort()).toEqual([
      "api POST /internal/calls/events",
      "bridge POST /calls",
      "bridge POST /calls/:callRef/handoff",
      "bridge POST /calls/:callRef/hangup",
      "bridge POST /calls/:callRef/inject",
    ]);
  });
  it("전부 HMAC 서명, 응답은 204", () => {
    for (const d of defs) {
      expect(d.auth).toBe("hmac");
      expect(d.response).toEqual({ status: 204 });
    }
  });
  it("경로의 동적 칸마다 params 스키마가 있다", () => {
    for (const d of defs) if (pathParamNames(d.path).length > 0) expect(d.params).toBeDefined();
  });
});

describe("운영 스키마 왕복", () => {
  it("AdminNumber: 끝 4자리만, 원문 번호 칸은 버린다", () => {
    const full: AdminNumber = { id: "n1", label: "가게", last4: "1234", purpose: "shop", placeRef: "p1", active: true };
    expect(roundTrip(AdminNumberSchema, full)).toEqual(full);
    const minimal: AdminNumber = { id: "n2", label: "", last4: "0000", purpose: "handoff", active: false };
    expect(roundTrip(AdminNumberSchema, minimal)).toEqual(minimal);
    expect(AdminNumberSchema.safeParse({ ...full, last4: "12345" }).success).toBe(false);
    expect(AdminNumberSchema.safeParse({ ...full, purpose: "other" }).success).toBe(false);
    expect(AdminNumberSchema.parse({ ...full, number: "+821012345678" })).toEqual(full);
  });

  it("MockSwitches: 확률 0~1, 선택 칸", () => {
    const full: MockSwitches = { enabled: true, rejectRate: 0.25, soldOutRate: 0, priceChanged: false, stepSec: 5, confirmDelaySec: 0 };
    expect(roundTrip(MockSwitchesSchema, full)).toEqual(full);
    const minimal: MockSwitches = { enabled: false, rejectRate: 1, soldOutRate: 1, priceChanged: true };
    expect(roundTrip(MockSwitchesSchema, minimal)).toEqual(minimal);
    expect(MockSwitchesSchema.safeParse({ ...full, rejectRate: 1.1 }).success).toBe(false);
    expect(MockSwitchesSchema.safeParse({ ...full, soldOutRate: -0.1 }).success).toBe(false);
    expect(MockSwitchesSchema.safeParse({ ...full, stepSec: 1.5 }).success).toBe(false);
  });
});
