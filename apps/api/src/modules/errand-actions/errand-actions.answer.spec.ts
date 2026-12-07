import { EventEmitter2 } from "@nestjs/event-emitter";
import { Logger, Module } from "@nestjs/common";
import { API_ROUTES, AppError, ConfirmCardSchema, OptionDetailSchema } from "@yongi/shared";
import type { Address, ChatEvent } from "@yongi/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testConfig } from "../../../test/config";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { EVENTS } from "../../common/events";
import type { ChatPublishEvent } from "../../common/events";
import { CardsService } from "../cards/cards.service";
import { ConnectorsService } from "../connectors/connectors.service";
import { ConsentRepository } from "../consent/consent.repository";
import { ConsentService } from "../consent/consent.service";
import { ErrandsRepository } from "../errands/errands.repository";
import { ErrandsService } from "../errands/errands.service";
import type { JobsService } from "../jobs/jobs.service";
import { MocksRepository } from "../mocks/mocks.repository";
import { MocksService } from "../mocks/mocks.service";
import { ErrandActionsController } from "./errand-actions.controller";
import { ErrandActionsService } from "./errand-actions.service";

// 2026-12-05 12:00 KST (토요일). 연결 패키지 시험의 기준 시각
const NOW = Date.UTC(2026, 11, 5, 3, 0, 0);
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2" as Address;

describe("POST /errands/:id/answer 나눔 (HTTP, 실제 Postgres, 가짜 환불 전화 서비스)", () => {
  let t: TestDb;
  let userId: string;
  let app: TestApp;
  const clock = { now: NOW, nowMs() { return this.now; } };
  let events: EventEmitter2;
  let published: ChatEvent[];
  let errands: ErrandsService;
  let cards: CardsService;
  let connectors: ConnectorsService;
  let svc: ErrandActionsService;
  let jobs: { register: ReturnType<typeof vi.fn>; enqueue: ReturnType<typeof vi.fn> };
  const refund = { answerAsk: vi.fn(), answerRefundCheck: vi.fn() };
  const callsFake = { answersOf: vi.fn() };
  const users = { walletOf: async () => WALLET, isServerPaused: async () => false, get: async () => ({ yongiName: "꽃용이" }) };

  beforeAll(async () => {
    vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    t = await createTestDb();
    userId = await insertUser(t.db);
    events = new EventEmitter2();
    published = [];
    events.on(EVENTS.chatPublish, (e: ChatPublishEvent) => published.push(e.event));
    jobs = { register: vi.fn(), enqueue: vi.fn(async () => true) };
    const mocks = new MocksService({} as never, jobs as unknown as JobsService, new MocksRepository(t.db), testConfig(), {} as never, events);
    connectors = new ConnectorsService(mocks, {} as never, jobs as unknown as JobsService, clock);
    errands = new ErrandsService(new ErrandsRepository(t.db), events);
    const consent = new ConsentService(new ConsentRepository(t.db), testConfig(), clock, jobs as unknown as JobsService);
    cards = new CardsService(consent, users as never, clock);
    svc = new ErrandActionsService(errands, cards, consent, {} as never, callsFake as never, connectors, users as never, {} as never, jobs as unknown as JobsService, {} as never, events, clock, refund as never);
    events.on(EVENTS.errandChanged, (e: { errandId: string; to: string }) => svc.onCallErrandChanged(e));
    @Module({ controllers: [ErrandActionsController], providers: [{ provide: ErrandActionsService, useValue: svc }] })
    class TestModule {}
    app = await startApp({ imports: [TestModule, fakeSessionModule({ tok: authUser(userId, WALLET) })] });
  });
  afterAll(async () => {
    await app.close();
    await t.drop();
  });
  beforeEach(() => {
    clock.now = NOW;
    published.length = 0;
    refund.answerAsk.mockReset().mockResolvedValue(undefined);
    refund.answerRefundCheck.mockReset().mockResolvedValue(undefined);
  });

  const answer = (id: string, body: { optionId: string; questionId?: string; seatClass?: string; slot?: string } | { text: string }) => app.call("POST", "/errands/" + id + "/answer", { token: "tok", body });

  async function refundErrand(stage: "running" | "refund_pending") {
    const e = await errands.create({ userId, kind: "call_refund" });
    await errands.applyEvent(e.id, { type: "planning_started", source: "server" });
    await errands.applyEvent(e.id, { type: "card_issued", source: "server" });
    await errands.applyEvent(e.id, { type: "consent_used", source: "user" });
    if (stage === "refund_pending") await errands.applyEvent(e.id, { type: "call_ended", source: "bridge", substep: "refund_pending" });
    return e;
  }

  it("환불 통화 중 물음: allow, deny는 calls.answerAsk로 간다. 같은 답을 다시 누르면 첫 결과 (다시 부르지 않는다), 다른 답은 서비스가 거절한다", async () => {
    const e = await refundErrand("running");
    const first = await callRoute(app, API_ROUTES.errandsAnswer, { token: "tok", params: { id: e.id }, body: { optionId: "allow" } });
    expect(first.data.errand.id).toBe(e.id);
    expect(refund.answerAsk).toHaveBeenCalledWith(userId, e.id, "allow", undefined);
    const again = await answer(e.id, { optionId: "allow" });
    expect(again.status).toBe(200);
    expect(refund.answerAsk).toHaveBeenCalledTimes(1);
    // 다른 답: 서비스가 지난 물음이라 거절한다
    refund.answerAsk.mockRejectedValueOnce(new AppError("VALIDATION", "그 물음은 지났다"));
    expect((await answer(e.id, { optionId: "deny" })).status).toBe(400);
    // 60초가 지나면 같은 답도 새 물음의 답이다
    clock.now = NOW + 61_000;
    await answer(e.id, { optionId: "allow" });
    expect(refund.answerAsk).toHaveBeenCalledTimes(3);
    // 글로 답하는 길은 없다
    expect((await answer(e.id, { text: "응" })).status).toBe(400);
  });

  it("환불 통화 중 물음이 둘: questionId가 calls.answerAsk까지 가고, 물음마다 따로 센다 (한 물음의 allow가 다른 물음의 allow를 첫 결과로 치지 않는다)", async () => {
    const e = await refundErrand("running");
    await callRoute(app, API_ROUTES.errandsAnswer, { token: "tok", params: { id: e.id }, body: { optionId: "allow", questionId: "q1" } });
    expect(refund.answerAsk).toHaveBeenLastCalledWith(userId, e.id, "allow", "q1");
    await answer(e.id, { optionId: "allow", questionId: "q2" });
    expect(refund.answerAsk).toHaveBeenCalledTimes(2);
    expect(refund.answerAsk).toHaveBeenLastCalledWith(userId, e.id, "allow", "q2");
    // 같은 물음의 같은 답은 첫 결과
    await answer(e.id, { optionId: "allow", questionId: "q2" });
    expect(refund.answerAsk).toHaveBeenCalledTimes(2);
  });

  it("환불 확인: received는 calls.answerRefundCheck로 끝나고 다시 눌러도 첫 결과, not_yet은 60초 안에 두 번 눌러도 한 번만 센다", async () => {
    const e = await refundErrand("refund_pending");
    refund.answerRefundCheck.mockImplementation(async (_u: string, id: string, option: string) => {
      if (option === "received") await errands.applyEvent(id, { type: "external_done", source: "user" });
    });
    await answer(e.id, { optionId: "not_yet" });
    await answer(e.id, { optionId: "not_yet" });
    expect(refund.answerRefundCheck).toHaveBeenCalledTimes(1);
    expect((await errands.get(userId, e.id)).status).toBe("waiting_external");
    const done = await callRoute(app, API_ROUTES.errandsAnswer, { token: "tok", params: { id: e.id }, body: { optionId: "received" } });
    expect(done.data.errand.status).toBe("done");
    const callsBefore = refund.answerRefundCheck.mock.calls.length;
    const again = await callRoute(app, API_ROUTES.errandsAnswer, { token: "tok", params: { id: e.id }, body: { optionId: "received" } });
    expect(again.data.errand.status).toBe("done");
    expect(refund.answerRefundCheck).toHaveBeenCalledTimes(callsBefore);
    // 끝난 심부름에 다른 답은 거절
    expect((await answer(e.id, { optionId: "not_yet" })).status).toBe(400);
  });

  it("남의 환불 심부름이나 알 수 없는 상태는 답할 수 없다", async () => {
    const other = await insertUser(t.db);
    const theirs = await errands.create({ userId: other, kind: "call_refund" });
    expect((await answer(theirs.id, { optionId: "allow" })).status).toBe(404);
    const draftOnly = await errands.create({ userId, kind: "call_refund" });
    expect((await answer(draftOnly.id, { optionId: "allow" })).status).toBe(400);
    expect(refund.answerAsk).not.toHaveBeenCalled();
  });

  // ---------------------------------------------------------------- 예약 후보 고르기

  /** 실제 연결의 검색 결과로 후보 카드를 만들고 `needs_info` 심부름에 싣는다 (agent가 할 일의 같은 값). */
  async function optionsErrand() {
    const found = await connectors.search(userId, { kind: "reservation", query: "강남 화로", constraints: { date: "2026-12-08" } });
    const cand = found[0];
    if (cand === undefined) throw new Error("후보가 없다");
    const offer = await connectors.getOffer(userId, "reservation-mock", cand.offerRef);
    const startAtMs = offer.options?.find((o) => o.startAtMs !== undefined)?.startAtMs;
    if (startAtMs === undefined) throw new Error("시각이 없다");
    const e = await errands.create({ userId, kind: "reservation", source: "server" });
    await errands.applyEvent(e.id, { type: "planning_started", source: "server" });
    await errands.applyEvent(e.id, { type: "info_asked", source: "server" });
    const card = cards.reserveOptions({ errandId: e.id, areaText: "강남역 근처", candidates: [{ id: cand.offerRef, shopName: "강남 화로", whenText: "화요일 저녁 7시", seatText: "4명 자리 있음", depositAokrw: 20_000n * 10n ** 18n }] });
    const pick = { partySize: 4, candidates: [{ id: cand.offerRef, shopName: "강남 화로", serviceId: "reservation-mock", offerRef: cand.offerRef, startAtMs }] };
    await svc.issueReserveOptions(userId, e.id, card, pick);
    return { e, cand, card };
  }

  it("예약 후보 pick: 카드에 있는 후보만 받고(아무 optionId는 400), 고르면 자리 보류, 확인 카드(토큰)가 나오고 원래 심부름은 닫힌다. 다시 눌러도 같은 새 심부름", async () => {
    const { e, cand } = await optionsErrand();
    expect((await answer(e.id, { optionId: "아무거나" })).status).toBe(400);
    expect((await errands.get(userId, e.id)).status).toBe("needs_info");

    const res = await callRoute(app, API_ROUTES.errandsAnswer, { token: "tok", params: { id: e.id }, body: { optionId: cand.offerRef } });
    const next = res.data.errand;
    expect(next.id).not.toBe(e.id);
    expect(next.status).toBe("awaiting_confirm");
    expect((await errands.get(userId, e.id)).status).toBe("cancelled");
    expect(await connectors.status(userId, "reservation-mock", next.id)).toMatchObject({ substep: "held" });
    const sent = published.find((p) => p.type === "confirm_card");
    if (sent?.type !== "confirm_card") throw new Error("카드가 안 나갔다");
    ConfirmCardSchema.parse(sent.card);
    expect(sent.card).toMatchObject({ action: "pay", errandId: next.id });
    expect(sent.card.consentToken).toBeTruthy();
    expect(sent.card.say).toContain("강남 화로");

    const again = await callRoute(app, API_ROUTES.errandsAnswer, { token: "tok", params: { id: e.id }, body: { optionId: cand.offerRef } });
    expect(again.data.errand.id).toBe(next.id);
    expect(published.filter((p) => p.type === "confirm_card")).toHaveLength(1);
  });

  it("예약 후보 세부 시트 글(GET options/:optionId): 위치, 보증금, 취소 규칙과 같은 pick 버튼. 읽기만 한다 (심부름 상태 그대로). 카드에 없는 후보 400, 남의 심부름 404", async () => {
    const { e, cand } = await optionsErrand();
    const res = await callRoute(app, API_ROUTES.errandsOptionDetail, { token: "tok", params: { id: e.id, optionId: cand.offerRef } });
    expect(res.status).toBe(200);
    expect(OptionDetailSchema.safeParse(res.data).success).toBe(true);
    expect(res.data).toMatchObject({
      kind: "reserve",
      title: "강남 화로",
      sub: "강남역 근처",
      rows: [
        { label: "보증금", value: "20,000원", tone: "strong" },
        { label: "취소", value: expect.stringContaining("24시간 전까지") },
      ],
      button: { label: "이 가게로 정하기", action: { do: "pick", optionId: cand.offerRef, text: "강남 화로로 해 줘" } },
    });
    expect((await errands.get(userId, e.id)).status).toBe("needs_info");
    expect(published.filter((p) => p.type === "confirm_card")).toHaveLength(0);
    expect((await app.call("GET", "/errands/" + e.id + "/options/" + encodeURIComponent("아무거나"), { token: "tok" })).status).toBe(400);
    const stranger = await insertUser(t.db);
    const theirs = await errands.create({ userId: stranger, kind: "reservation" });
    expect((await app.call("GET", "/errands/" + theirs.id + "/options/" + encodeURIComponent(cand.offerRef), { token: "tok" })).status).toBe(404);
  });

  it("예약 후보 세부 시트(시간대): 빈 시간대가 알약으로 오고(시각 글, 처음은 후보가 가진 시각), 시간마다 {시각}로 예약하기 버튼(pick + slot). 빈 시간 줄은 없다", async () => {
    const { e, cand } = await optionsErrand();
    const res = await callRoute(app, API_ROUTES.errandsOptionDetail, { token: "tok", params: { id: e.id, optionId: cand.offerRef } });
    expect(OptionDetailSchema.safeParse(res.data).success).toBe(true);
    expect(res.data).toMatchObject({
      kind: "reserve",
      slotsLabel: "화요일 빈 시간",
      chosen: "19:00",
      slots: [{ id: "19:00", label: "7:00", button: { label: "7:00로 예약하기", action: { do: "pick", optionId: cand.offerRef, text: "강남 화로 7:00로 해 줘", slot: "19:00" } } }],
    });
    if (res.data.kind !== "reserve") throw new Error("식당이 아니다");
    expect(res.data.rows.map((r) => r.label)).toEqual(["보증금", "취소"]);
  });

  it("예약 후보 pick + slot: 고르는 때 그 시간대를 연결에서 다시 읽고, 견적의 시각은 연결이 준 값이다 (클라이언트 값이 아니다). 같은 시간대를 다시 누르면 첫 결과, 다른 시간대는 거절", async () => {
    const { e, cand } = await optionsErrand();
    const real = connectors.getOffer.bind(connectors);
    const realQuote = connectors.quote.bind(connectors);
    const later = Date.UTC(2026, 11, 8, 10, 30, 0); // 12/8 19:30 KST
    const realStart = Date.UTC(2026, 11, 8, 10, 0, 0); // 12/8 19:00 KST (목 연결이 아는 시간)
    const quoted: number[] = [];
    const spyOffer = vi.spyOn(connectors, "getOffer").mockImplementation(async (u, sid, ref) => {
      const o = await real(u, sid, ref);
      return { ...o, options: [...(o.options ?? []), { id: "19:30", label: { text: "19:30", source: "reservation-mock" } as never, available: true, startAtMs: later }] };
    });
    const spyQuote = vi.spyOn(connectors, "quote").mockImplementation(async (u, sid, ref, params) => {
      if (params.kind === "reservation") quoted.push(params.startAtMs);
      // 목 연결은 19:30을 모른다: 견적은 같은 값으로 받되, 서버가 연결의 시각을 넘겼는지만 본다
      return realQuote(u, sid, ref, params.kind === "reservation" ? { ...params, startAtMs: params.startAtMs === later ? realStart : params.startAtMs } : params);
    });
    try {
      const first = await callRoute(app, API_ROUTES.errandsAnswer, { token: "tok", params: { id: e.id }, body: { optionId: cand.offerRef, slot: "19:30" } });
      expect(first.data.errand.status).toBe("awaiting_confirm");
      expect(quoted.length).toBeGreaterThan(0);
      expect(new Set(quoted)).toEqual(new Set([later])); // 견적 때마다 연결이 준 시각
      const again = await callRoute(app, API_ROUTES.errandsAnswer, { token: "tok", params: { id: e.id }, body: { optionId: cand.offerRef, slot: "19:30" } });
      expect(again.data.errand.id).toBe(first.data.errand.id);
      expect((await answer(e.id, { optionId: cand.offerRef, slot: "19:00" })).status).toBe(400);
      expect((await answer(e.id, { optionId: cand.offerRef })).status).toBe(400);
    } finally {
      spyOffer.mockRestore();
      spyQuote.mockRestore();
    }
  });

  it("예약 후보 pick + slot: 시간대가 없어졌거나 자리가 없으면 거절하고 후보 카드는 그대로 다시 고를 수 있다 (다른 시간으로 바꾸지 않는다)", async () => {
    const { e, cand } = await optionsErrand();
    const real = connectors.getOffer.bind(connectors);
    const spy = vi.spyOn(connectors, "getOffer").mockImplementation(async (u, sid, ref) => {
      const o = await real(u, sid, ref);
      return { ...o, options: (o.options ?? []).map((x) => ({ ...x, available: false })) };
    });
    try {
      expect((await answer(e.id, { optionId: cand.offerRef, slot: "19:00" })).status).toBe(409);
      expect((await errands.get(userId, e.id)).status).toBe("needs_info");
      expect((await answer(e.id, { optionId: cand.offerRef, slot: "23:00" })).status).toBe(400);
      expect((await errands.get(userId, e.id)).status).toBe("needs_info");
      expect(published.filter((p) => p.type === "confirm_card")).toHaveLength(0);
    } finally {
      spy.mockRestore();
    }
    // 시트를 다시 열면 자리가 풀려 있고, 다시 고를 수 있다
    const ok = await callRoute(app, API_ROUTES.errandsAnswer, { token: "tok", params: { id: e.id }, body: { optionId: cand.offerRef, slot: "19:00" } });
    expect(ok.data.errand.status).toBe("awaiting_confirm");
  });

  it("예약 후보 pick + slot: 보류가 자리 없음이거나 전화로 확인하는 가게면 후보의 원래 시각으로 잇지 않고 거절한다 (errand.answered 없음, 후보 카드는 다시 고를 수 있다)", async () => {
    const answered: unknown[] = [];
    const listener = (x: unknown) => answered.push(x);
    events.on(EVENTS.errandAnswered, listener);
    try {
      const { e, cand } = await optionsErrand();
      const hold = vi.spyOn(connectors, "hold").mockRejectedValue(new AppError("OFFER_SOLD_OUT", "자리 없음"));
      try {
        expect((await answer(e.id, { optionId: cand.offerRef, slot: "19:00" })).status).toBe(409);
      } finally {
        hold.mockRestore();
      }
      expect((await errands.get(userId, e.id)).status).toBe("needs_info");
      const real = connectors.getOffer.bind(connectors);
      const call = vi.spyOn(connectors, "getOffer").mockImplementation(async (u, sid, ref) => ({ ...(await real(u, sid, ref)), confirmBy: "call" as const }));
      try {
        expect((await answer(e.id, { optionId: cand.offerRef, slot: "19:00" })).status).toBe(400);
      } finally {
        call.mockRestore();
      }
      expect((await errands.get(userId, e.id)).status).toBe("needs_info");
      expect(published.filter((p) => p.type === "confirm_card")).toHaveLength(0);
      expect(answered).toEqual([]);
      // 같은 후보를 시간 없이 고르는 기존 길은 그대로 카드가 나온다
      const ok = await callRoute(app, API_ROUTES.errandsAnswer, { token: "tok", params: { id: e.id }, body: { optionId: cand.offerRef, slot: "19:00" } });
      expect(ok.data.errand.status).toBe("awaiting_confirm");
    } finally {
      events.off(EVENTS.errandAnswered, listener);
    }
  });

  it("slot은 식당 후보에만 있다 (다른 종류에 보내면 400)", async () => {
    const e = await errands.create({ userId, kind: "order" });
    await errands.applyEvent(e.id, { type: "planning_started", source: "server" });
    await errands.applyEvent(e.id, { type: "info_asked", source: "server" });
    expect((await answer(e.id, { optionId: "x", slot: "19:00" })).status).toBe(400);
  });

  it("seatClass는 열차 후보에만 있다: 식당 후보에 보내면 400이고 후보 카드는 그대로", async () => {
    const { e, cand } = await optionsErrand();
    expect((await answer(e.id, { optionId: cand.offerRef, seatClass: "특실" })).status).toBe(400);
    expect((await errands.get(userId, e.id)).status).toBe("needs_info");
  });

  it("후보 카드가 없는 심부름에 optionId를 보내면 400. 글 답은 기존대로 planning과 errand.answered", async () => {
    const got: unknown[] = [];
    events.on(EVENTS.errandAnswered, (x: unknown) => got.push(x));
    const e = await errands.create({ userId, kind: "order" });
    await errands.applyEvent(e.id, { type: "planning_started", source: "server" });
    await errands.applyEvent(e.id, { type: "info_asked", source: "server" });
    expect((await answer(e.id, { optionId: "x" })).status).toBe(400);
    const ok = await callRoute(app, API_ROUTES.errandsAnswer, { token: "tok", params: { id: e.id }, body: { text: "두 개요" } });
    expect(ok.data.errand.status).toBe("planning");
    expect(got).toEqual([{ userId, errandId: e.id, answer: { text: "두 개요" } }]);
  });

  it("issueReserveOptions: 이 심부름의 후보 카드만 받는다 (남의 심부름, 다른 심부름의 카드, 문맥에 없는 후보는 거절)", async () => {
    const { e, cand, card } = await optionsErrand();
    expect((await errands.get(userId, e.id)).lastCard).toEqual(card);
    const other = await errands.create({ userId, kind: "reservation" });
    await errands.applyEvent(other.id, { type: "planning_started", source: "server" });
    await errands.applyEvent(other.id, { type: "info_asked", source: "server" });
    await expect(svc.issueReserveOptions(userId, other.id, card)).rejects.toMatchObject({ code: "VALIDATION" });
    const bad = { ...card, errandId: other.id, options: card.options?.map((o) => ({ ...o, id: "없는 후보" })) };
    await expect(svc.issueReserveOptions(userId, other.id, bad, { partySize: 4, candidates: [{ id: cand.offerRef, shopName: "x", serviceId: "reservation-mock", offerRef: cand.offerRef, startAtMs: 1 }] })).rejects.toMatchObject({ code: "VALIDATION" });
    const stranger = await insertUser(t.db);
    await expect(svc.issueReserveOptions(stranger, e.id, card)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  async function planningParent() {
    const found = await connectors.search(userId, { kind: "reservation", query: "강남 화로", constraints: { date: "2026-12-08" } });
    const cand = found[0];
    if (cand === undefined) throw new Error("후보가 없다");
    const offer = await connectors.getOffer(userId, "reservation-mock", cand.offerRef);
    const startAtMs = offer.options?.find((o) => o.startAtMs !== undefined)?.startAtMs ?? 0;
    const params = { kind: "reservation" as const, startAtMs, partySize: 4 };
    const q = await connectors.quote(userId, "reservation-mock", cand.offerRef, params);
    const stored = {
      title: "강남 화로 보증금", serviceName: "예약 서비스", amountAokrw: q.amountAokrw.toString(), quoteHash: q.quoteHash, expiresAtMs: q.expiresAtMs, offerRef: q.offerRef,
      searchOfferRef: cand.offerRef, quoteParams: params, payeeLabel: "강남 화로 (예약 서비스)",
      lines: q.lines.map((l) => ({ label: l.label, qty: l.qty, unitAokrw: l.unitAokrw.toString(), amountAokrw: l.amountAokrw.toString() })),
    };
    const parent = await errands.create({ userId, kind: "reservation", serviceId: "reservation-mock", amountAokrw: q.amountAokrw, quote: stored });
    await errands.applyEvent(parent.id, { type: "planning_started", source: "server" });
    const call = await errands.create({ userId, kind: "call_shop", parentId: parent.id });
    await errands.applyEvent(call.id, { type: "planning_started", source: "server" });
    await errands.applyEvent(call.id, { type: "card_issued", source: "server" });
    return { parent, call, q };
  }

  it("전화로 확인한 뒤 예약 잇기: 자리 답이 있으면 다시 견적, 보류, 보증금 확인 카드(토큰). 다시 부르면 같은 카드", async () => {
    const { parent, call } = await planningParent();
    callsFake.answersOf.mockResolvedValue({ q1: "네, 자리 있어요" });
    const out = await svc.draftReservationAfterCall(userId, parent.id);
    if (out === undefined) throw new Error("카드가 없다");
    ConfirmCardSchema.parse(out.card);
    expect(callsFake.answersOf).toHaveBeenCalledWith(call.id);
    expect(out.card).toMatchObject({ action: "pay", errandId: parent.id });
    expect(out.card.consentToken).toBeTruthy();
    expect(await connectors.status(userId, "reservation-mock", parent.id)).toMatchObject({ substep: "held" });
    expect((await svc.draftReservationAfterCall(userId, parent.id))?.card).toEqual(out.card);
    const order = await errands.create({ userId, kind: "order" });
    await expect(svc.draftReservationAfterCall(userId, order.id)).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("자리 답이 없거나 없다는 답이면 카드를 내지 않고 예약을 접는다 (통화가 끝났다는 것만으로는 자리 확인이 아니다)", async () => {
    for (const answers of [{}, { q1: "죄송하지만 그 시간은 자리 없어요" }]) {
      const { parent } = await planningParent();
      callsFake.answersOf.mockResolvedValue(answers);
      expect(await svc.draftReservationAfterCall(userId, parent.id)).toBeUndefined();
      expect((await errands.get(userId, parent.id)).status).toBe("cancelled");
      expect(published.filter((p) => p.type === "confirm_card" && p.card.errandId === parent.id)).toHaveLength(0);
    }
  });

  it("전화 확인 카드를 안 누르면(기다림 시간 뒤 작업) 예약과 전화 카드를 접는다. 전화가 걸리는 중이면 그대로", async () => {
    const idle = await planningParent();
    expect(await svc.expireCallParent(idle.parent.id)).toBe(true);
    expect((await errands.get(userId, idle.parent.id)).status).toBe("cancelled");
    expect((await errands.get(userId, idle.call.id)).status).toBe("cancelled");

    const live = await planningParent();
    await errands.applyEvent(live.call.id, { type: "consent_used", source: "user" });
    expect(await svc.expireCallParent(live.parent.id)).toBe(false);
    expect((await errands.get(userId, live.parent.id)).status).toBe("planning");
  });

  it("전화 카드에서 그만둘래를 누르면 그 전화를 기다리던 예약도 접힌다", async () => {
    const { parent, call } = await planningParent();
    await svc.decline(userId, call.id);
    expect((await errands.get(userId, call.id)).status).toBe("cancelled");
    expect((await errands.get(userId, parent.id)).status).toBe("cancelled");
  });
});
