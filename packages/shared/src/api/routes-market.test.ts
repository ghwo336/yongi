import { describe, expect, it } from "vitest";
import { AppRouteSchema } from "./card";
import { MarketCardPartSchema } from "./market";
import { ADMIN_ROUTES, AdminNumberCreateBodySchema, DisputeBodySchema, MARKET_ROUTES, PatchListingBodySchema, RateBodySchema } from "./routes-market";
import { pathParamNames, routeKey } from "./route";
import type { RouteDef } from "./route";

function roundTrip<T>(schema: { parse(v: unknown): T }, value: T): T {
  return schema.parse(JSON.parse(JSON.stringify(value)));
}

describe("중고, 용이끼리 요청", () => {
  it("매물 고치기: 최저가는 aokrw 문자열, 응답에는 floorSet 표시만", () => {
    const body = { title: "자전거", floor: "40000000000000000000000", slots: ["토 오후"], photoIds: ["p1"] };
    expect(roundTrip(PatchListingBodySchema, body)).toEqual(body);
    expect(PatchListingBodySchema.safeParse({ floor: 40000 }).success).toBe(false);
    expect(roundTrip(PatchListingBodySchema, { priceShown: "50000000000000000000000" })).toEqual({ priceShown: "50000000000000000000000" });
    expect(PatchListingBodySchema.safeParse({ priceShown: "50,000원" }).success).toBe(false);
    expect(PatchListingBodySchema.safeParse({ priceShown: 50000 }).success).toBe(false);
    expect(PatchListingBodySchema.safeParse({ floor: "4만 원" }).success).toBe(false);
  });

  it("이의: 사유 네 가지", () => {
    for (const reason of ["not_as_described", "broken", "missing_parts", "other"] as const) {
      expect(roundTrip(DisputeBodySchema, { reason, note: "n", photoIds: ["p"] })).toEqual({ reason, note: "n", photoIds: ["p"] });
    }
    expect(DisputeBodySchema.safeParse({ reason: "changed_mind" }).success).toBe(false);
  });

  it("별점 1~5", () => {
    expect(RateBodySchema.safeParse({ stars: 5 }).success).toBe(true);
    expect(RateBodySchema.safeParse({ stars: 0 }).success).toBe(false);
    expect(RateBodySchema.safeParse({ stars: 6 }).success).toBe(false);
  });

  it("막은 사람 응답에는 용이 이름, 종, 평판, peerRef뿐 (user id 칸이 없다)", () => {
    const res = { blocked: [{ peerRef: "pr_u2", yongiName: "별똥", species: "star" as const, reputation: { deals: 1, stars: 4, noShows: 0, verified: false } }] };
    expect(roundTrip(MARKET_ROUTES.peerBlocksList.response.schema, res)).toEqual(res);
  });

  it("내 매물 화면 응답", () => {
    const res = { listings: [], wants: [{ id: "w1", errandId: "e1", summary: "자전거", conditions: ["10만 원 이하"], area: "성수동", status: "wanting" as const }], deals: [] };
    expect(roundTrip(MARKET_ROUTES.marketMine.response.schema, res)).toEqual(res);
  });

  it("사진 올리기는 multipart", () => {
    expect(MARKET_ROUTES.marketPhotos.multipart).toBe(true);
    expect("body" in MARKET_ROUTES.marketPhotos).toBe(false);
  });
});

describe("운영 요청", () => {
  it("번호 추가: E.164, 목적 셋", () => {
    const body = { label: "성수 식당", e164: "+8221234567", purpose: "shop" as const, placeRef: "p1" };
    expect(roundTrip(AdminNumberCreateBodySchema, body)).toEqual(body);
    expect(AdminNumberCreateBodySchema.safeParse({ ...body, e164: "02-123-4567" }).success).toBe(false);
    expect(AdminNumberCreateBodySchema.safeParse({ ...body, purpose: "spam" }).success).toBe(false);
  });

  it("번호 응답에는 원문이 없다 (끝 4자리만)", () => {
    const parsed = ADMIN_ROUTES.adminNumbersList.response.schema.parse({
      numbers: [{ id: "n1", label: "식당", last4: "4567", purpose: "shop", active: true, e164: "+8221234567" }],
    }) as { numbers: Record<string, unknown>[] };
    expect(Object.keys(parsed.numbers[0] ?? {}).sort()).toEqual(["active", "id", "label", "last4", "purpose"]);
  });

  it("번호 고치기: placeRef는 null로 지울 수 있다", () => {
    expect(roundTrip(ADMIN_ROUTES.adminNumbersPatch.body, { placeRef: null, active: false })).toEqual({ placeRef: null, active: false });
  });

  it("목 스위치: 일부 칸만, serviceId는 -mock 넷만", () => {
    const body = { rejectRate: 0.5, priceChanged: true };
    expect(roundTrip(ADMIN_ROUTES.adminMocks.body, body)).toEqual(body);
    expect(ADMIN_ROUTES.adminMocks.body.safeParse({ rejectRate: 2 }).success).toBe(false);
    expect(ADMIN_ROUTES.adminMocks.params.safeParse({ serviceId: "order-mock" }).success).toBe(true);
    expect(ADMIN_ROUTES.adminMocks.params.safeParse({ serviceId: "market" }).success).toBe(false);
  });

  it("분쟁 판정은 메모 필수 (audit_log)", () => {
    expect(ADMIN_ROUTES.adminMarketResolve.body.safeParse({ toSeller: true, note: "" }).success).toBe(false);
    expect(roundTrip(ADMIN_ROUTES.adminMarketResolve.body, { toSeller: false, note: "사진 확인" })).toEqual({ toSeller: false, note: "사진 확인" });
  });

  it("health는 인증 없음, deep은 운영자", () => {
    expect(ADMIN_ROUTES.health.auth).toBe("none");
    expect(ADMIN_ROUTES.healthDeep.auth).toBe("admin");
    const deep = { ok: true, db: true, rpcLastBlockAtMs: 1, bridge: true, queueBacklog: 0 };
    expect(roundTrip(ADMIN_ROUTES.healthDeep.response.schema, deep)).toEqual(deep);
  });
});

describe("중고, 용이끼리, 운영 경로 목록 (api.md)", () => {
  const market: RouteDef[] = Object.values(MARKET_ROUTES);
  const admin: RouteDef[] = Object.values(ADMIN_ROUTES);
  it("중고와 용이끼리 스물, 운영과 헬스 여덟", () => {
    expect(market).toHaveLength(20);
    expect(admin.map(routeKey).sort()).toEqual(
      [
        "api POST /admin/market/deals/:id/resolve", "api POST /admin/market/deals/:id/force-open", "api GET /health", "api GET /health/deep", "api GET /admin/numbers",
        "api POST /admin/numbers", "api PATCH /admin/numbers/:id", "api POST /admin/mocks/:serviceId",
      ].sort(),
    );
  });
  it("동적 칸마다 params, 운영 경로는 운영자 가드 (health 제외)", () => {
    for (const d of [...market, ...admin]) if (pathParamNames(d.path).length > 0) expect(d.params).toBeDefined();
    for (const d of market) expect(d.auth).toBe("session");
    for (const d of admin) if (d.path !== "/health") expect(d.auth).toBe("admin");
  });
});

describe("Y-40 판매자 못 만났어", () => {
  it("선택은 reschedule과 cancel 둘뿐이고, 판매자 경로는 세션이다", () => {
    expect(roundTrip(MARKET_ROUTES.marketDealNotMet.body, { choice: "reschedule", round: 0 })).toEqual({ choice: "reschedule", round: 0 });
    expect(roundTrip(MARKET_ROUTES.marketDealNotMet.body, { choice: "cancel", round: 2 })).toEqual({ choice: "cancel", round: 2 });
    expect(MARKET_ROUTES.marketDealNotMet.body.safeParse({ choice: "refund", round: 0 }).success).toBe(false);
    expect(MARKET_ROUTES.marketDealNotMet.body.safeParse({}).success).toBe(false);
    expect(MARKET_ROUTES.marketDealNotMet.body.safeParse({ choice: "cancel" }).success).toBe(false); // round 없음
    expect(MARKET_ROUTES.marketDealNotMet.path).toBe("/market/deals/:id/not-met");
    expect(AppRouteSchema.safeParse("market/not-met/[id]").success).toBe(true);
  });
});

describe("Y-25 peerRef와 구독 그만두기", () => {
  it("막기는 peerRef로 더하고 푼다 (user id는 받지 않는다)", () => {
    expect(MARKET_ROUTES.peerBlocksAdd.body.safeParse({ peerRef: "pr_1" }).success).toBe(true);
    expect(MARKET_ROUTES.peerBlocksAdd.body.safeParse({ userId: "u1" }).success).toBe(false);
    expect(MARKET_ROUTES.peerBlocksRemove.path).toBe("/peer/blocks/:peerRef");
    expect(pathParamNames(MARKET_ROUTES.peerBlocksRemove.path)).toEqual(["peerRef"]);
  });

  it("끝 카드의 market 덧붙임은 dealId와 별점 물음 글을 싣는다", () => {
    const part = { receiptUrl: "https://x.test/tx/0x1", rateFor: "별용이와 거래는 어땠어요?", dealId: "d1" };
    expect(MarketCardPartSchema.parse(part)).toEqual(part);
    expect(MarketCardPartSchema.safeParse({ dealId: "" }).success).toBe(false);
  });
});

describe("용이끼리 탭 경로 (Y-36, DR-88)", () => {
  const thread = {
    id: "t1", errandId: "e1", kind: "market" as const, kindLabel: "중고 · 파는 중", role: "seller", theirs: { name: "별용이", species: "star" as const },
    title: "에어팟 프로 2세대 · 합정역", lastMessage: { from: "theirs" as const, text: "목요일 괜찮을까요?", atMs: 1 }, status: "talking" as const, updatedAtMs: 1, dateLabel: "오늘",
  };
  it("목록, 상세, 스트림은 읽기 경로 (GET, 세션)", () => {
    for (const def of [MARKET_ROUTES.peerThreadsList, MARKET_ROUTES.peerThreadGet, MARKET_ROUTES.peerStream]) {
      expect(def.method).toBe("GET");
      expect(def.auth).toBe("session");
    }
    expect("sse" in MARKET_ROUTES.peerStream.response).toBe(true);
    expect(pathParamNames(MARKET_ROUTES.peerThreadGet.path)).toEqual(["id"]);
  });
  it("목록 응답: 이야기, 확인 필요 여부, 다음 쪽", () => {
    const res = { threads: [thread], needsYou: false };
    expect(roundTrip(MARKET_ROUTES.peerThreadsList.response.schema, res)).toEqual(res);
    expect(MARKET_ROUTES.peerThreadsList.query.safeParse({ status: "done" }).success).toBe(true);
    expect(MARKET_ROUTES.peerThreadsList.query.safeParse({ status: "all" }).success).toBe(false);
  });
  it("이야기 응답에는 최저가, 최고가, 상대 id, 지갑 칸이 없다 (모르는 칸은 떨어진다)", () => {
    const detail = {
      thread, summary: { title: "에어팟", tag: "중고 · 내가 파는 중", lines: [{ label: "공개 가격", value: "180,000원" }], privateNote: "내 최저가는 상대 용이에게 보이지 않아요", floor: "100000", ceiling: "1" },
      messages: [{ id: "m1", from: "theirs" as const, text: "네", atMs: 1, dayLabel: "오늘", wallet: "0x1", userId: "u2" }],
    };
    const parsed = MARKET_ROUTES.peerThreadGet.response.schema.parse(detail);
    expect(JSON.stringify(parsed)).not.toMatch(/floor|ceiling|wallet|userId|최저가는 [0-9]/);
    expect(Object.keys(parsed.summary).sort()).toEqual(["lines", "privateNote", "tag", "title"]);
  });
  it("요약 줄은 1~4줄", () => {
    const schema = MARKET_ROUTES.peerThreadGet.response.schema.shape.summary;
    expect(schema.safeParse({ title: "a", tag: "b", lines: [] }).success).toBe(false);
    expect(schema.safeParse({ title: "a", tag: "b", lines: Array.from({ length: 5 }, () => ({ label: "a", value: "b" })) }).success).toBe(false);
  });
  it("스트림 사건은 말이나 상태 중 하나는 있어야 한다", () => {
    const schema = MARKET_ROUTES.peerStream.response.sse;
    expect(schema.safeParse({ threadId: "t1" }).success).toBe(false);
    expect(schema.safeParse({ threadId: "t1", status: "needs_you" }).success).toBe(true);
    expect(schema.safeParse({ threadId: "t1", message: { id: "m", from: "mine", text: "네", atMs: 1, dayLabel: "오늘" } }).success).toBe(true);
  });
});
