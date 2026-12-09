import { idleMarket } from "../../../test/agent-market";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { Logger } from "@nestjs/common";
import { ConfirmCardSchema, OptionDetailSchema } from "@yongi/shared";
import type { ChatEvent, ConfirmCard } from "@yongi/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testConfig } from "../../../test/config";
import { FakeBridge, makeCalls } from "../../../test/calls-kit";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { EVENTS } from "../../common/events";
import type { ChatPublishEvent } from "../../common/events";
import type { CallsService } from "../calls/calls.service";
import { CardsService } from "../cards/cards.service";
import { ConnectorsService } from "../connectors/connectors.service";
import { ConsentRepository } from "../consent/consent.repository";
import { ConsentService } from "../consent/consent.service";
import { ErrandActionsService } from "../errand-actions/errand-actions.service";
import { ErrandsRepository } from "../errands/errands.repository";
import { ErrandsService } from "../errands/errands.service";
import { JobsService } from "../jobs/jobs.service";
import { MocksRepository } from "../mocks/mocks.repository";
import { MocksService } from "../mocks/mocks.service";
import { AgentService } from "./agent.service";
import type { AgentTurnEvent } from "./agent.service";
import type { LlmChunk, LlmProvider } from "./llm/llm-provider";
import { RecordedLlmProvider } from "./llm/recorded-llm.provider";
import { buildAgentTools } from "./tools/index";
import { unknownLimits } from "./tools/get-limits.tool";
import { AgentToolRegistry } from "./tools/registry";
import type { ToolDeps } from "./tools/tool";

const call = (id: string, name: string, input: unknown): LlmChunk => ({ type: "tool_call", id, name, input });
const text = (t: string): LlmChunk => ({ type: "text", text: t });
const done: LlmChunk = { type: "done" };
// 2026-12-05 12:00 KST (토요일). 예약일은 내일 19:00
const NOW = Date.UTC(2026, 11, 5, 3, 0, 0);

async function drain(it: AsyncIterable<AgentTurnEvent>): Promise<AgentTurnEvent[]> {
  const out: AgentTurnEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}

describe("열차 흐름: 후보 카드(TrainPick), 고르기, 좌석 등급과 가격 보기, 가장 싼 좌석으로 확인 카드 (실제 Postgres, 목 연결, 녹화 모델)", () => {
  let t: TestDb;
  let userId: string;
  let deps: ToolDeps;
  let registry: AgentToolRegistry;
  let errands: ErrandsService;
  let connectors: ConnectorsService;
  let errandActions: ErrandActionsService;
  let calls: CallsService;
  let events: EventEmitter2;
  let published: ChatEvent[];
  const clock = { nowMs: (): number => NOW };
  const user = { displayName: "호재", yongiName: "꽃순이", species: "flower", serverPaused: false };
  const users = { get: async () => user, walletOf: async () => "0x" + "00".repeat(20), getPhoneForHandoff: async () => null, isServerPaused: async () => false };
  const jobs = { register: vi.fn(), enqueue: vi.fn(async () => true) };

  beforeAll(async () => {
    Logger.overrideLogger(false);
    t = await createTestDb();
    userId = await insertUser(t.db, { yongiName: "꽃순이", species: "flower" });
    events = new EventEmitter2();
    events.on(EVENTS.chatPublish, (e: ChatPublishEvent) => published.push(e.event));
    const realJobs = new JobsService(testConfig({ databaseUrl: t.url }));
    const mocks = new MocksService({} as never, realJobs, new MocksRepository(t.db), testConfig(), { addressOf: () => "0x" + "00".repeat(20), refund: async () => "0x" } as never, events);
    connectors = new ConnectorsService(mocks, {} as never, realJobs, clock);
    errands = new ErrandsService(new ErrandsRepository(t.db), events);
    const consent = new ConsentService(new ConsentRepository(t.db), testConfig(), clock, realJobs);
    const cards = new CardsService(consent, users as never, clock);
    calls = makeCalls({ t, clock, errands, cards, consent, users, jobs, events, bridge: new FakeBridge(clock.nowMs) });
    errandActions = new ErrandActionsService(errands, cards, consent, {} as never, calls, connectors, users as never, {} as never, jobs as never, {} as never, events, clock);
    deps = { connectors, calendar: {} as never, errands, errandActions, calls, market: {} as never, chatPhotos: {} as never, subscriptions: {} as never, writes: {} as never, cards, users: users as never, clock, limits: unknownLimits, cardCooldownMs: 30_000 };
    registry = new AgentToolRegistry();
    for (const tool of buildAgentTools(deps)) registry.register(tool);
  });
  afterAll(async () => {
    await t.drop();
  });
  beforeEach(async () => {
    published = [];
    await t.pool.query("delete from calls");
    await t.pool.query("delete from allowed_numbers");
    await t.pool.query("delete from consents where user_id = $1", [userId]);
    await t.pool.query("delete from errand_events where errand_id in (select id from errands where user_id = $1)", [userId]);
    await t.pool.query("delete from errands where user_id = $1", [userId]);
  });

  const service = (llm: LlmProvider): AgentService =>
    new AgentService(connectors, errands, {} as never, {} as never, users as never, {} as never, idleMarket(), {} as never, deps.cards, clock, testConfig(), registry, llm, events);
  const cardsOf = (es: AgentTurnEvent[]): ConfirmCard[] => es.flatMap((e) => (e.type === "card" ? [e.card] : []));
  const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 25));
  const toolResults = (llm: RecordedLlmProvider): string[] => (llm.requests.at(-1)?.messages ?? []).filter((m) => m.role === "tool").map((m) => m.content);

  const train = (c: Record<string, unknown> = {}) => ({ kind: "train", constraints: { depStation: "서울", arrStation: "부산", date: "2026-12-09", seatCount: 1, ...c } });
  const run = (llm: RecordedLlmProvider, text: string, history: Array<{ role: "user" | "assistant"; content: string }> = []) =>
    drain(service(llm as unknown as LlmProvider).runTurn(userId, { kind: "user_message", text }, history));

  it("열차가 둘 이상이면 TrainPick 카드를 띄운다: 원한 시각에 가까운 순 셋, 연습 예매 표시, 다른 날로. 모델에는 카드를 띄웠다고만 알린다", async () => {
    const llm = new RecordedLlmProvider([{ when: /예매/, steps: [[call("1", "search_services", train({ time: "15:00" })), done], [text("골라 주세용"), done]] }]);
    const [card] = cardsOf(await run(llm, "12/9 오후 3시 서울역에서 부산 KTX 예매해줘"));
    expect(ConfirmCardSchema.safeParse(card).success).toBe(true);
    expect(card).toMatchObject({ action: "none", mockNote: "연습 예매예요. 진짜 표가 아니에요", say: "12월 9일(수) 부산 가는 열차예용. 어느 걸로 할까용?" });
    expect(card?.options?.map((o) => [o.train?.dep.time, o.train?.arr.station])).toEqual([["15:00", "부산"], ["15:30", "부산"], ["16:00", "부산"]]);
    expect(card?.options?.[0]?.button).toMatchObject({ action: { do: "pick", text: "15:00 열차로 해 줘" } });
    expect(card?.secondary).toMatchObject({ label: "다른 날로", action: { do: "send" } });
    expect(card?.consentToken).toBeUndefined();
    const result = toolResults(llm)[0] ?? "";
    expect(result).toContain("optionsCard");
    expect(result).toContain("나열하지 말고");
    const { rows } = await t.pool.query("select kind, status from errands where id = $1", [card?.errandId]);
    expect(rows).toEqual([{ kind: "train", status: "needs_info" }]);
  });

  it("원한 시각 뒤 열차가 없으면 가장 가까운 열차를 카드로 보여 준다 (글만 답하지 않는다)", async () => {
    const llm = new RecordedLlmProvider([{ when: /예매/, steps: [[call("1", "search_services", train({ time: "23:30" })), done], [text("제일 가까운 걸 띄웠어용"), done]] }]);
    const [card] = cardsOf(await run(llm, "예매"));
    expect(card?.options?.map((o) => o.train?.dep.time)).toEqual(["21:00", "20:00", "19:00"]);
    expect(toolResults(llm)[0]).toContain('"nearest":true');
  });

  it("시각이 없으면 출발이 이른 순이고, 반대 방향(부산에서 서울)도 카드가 나온다", async () => {
    const llm = new RecordedLlmProvider([{ when: /예매/, steps: [[call("1", "search_services", train({ depStation: "부산", arrStation: "서울" })), done], [text("골라 주세용"), done]] }]);
    const [card] = cardsOf(await run(llm, "예매"));
    expect(card?.options?.map((o) => [o.train?.dep.station, o.train?.dep.time])).toEqual([["부산", "05:30"], ["부산", "06:00"], ["부산", "06:30"]]);
  });

  it("열차를 고르면(answer pick) 그 열차의 확인 카드(pay, 확인 토큰)를 대화로 보낸다. 좌석은 가장 싼 일반실, 후보 고르기 심부름은 닫힌다", async () => {
    const llm = new RecordedLlmProvider([{ when: /예매/, steps: [[call("1", "search_services", train({ time: "09:00" })), done], [text("골라 주세용"), done]] }]);
    const [card] = cardsOf(await run(llm, "예매"));
    expect(card?.options?.map((o) => o.train?.dep.time)).toEqual(["09:00", "09:30", "10:00"]);
    const pickId = card?.options?.[0]?.id ?? "";
    await expect(errandActions.answer(userId, card?.errandId ?? "", { optionId: "아무거나" })).rejects.toMatchObject({ code: "VALIDATION" });
    await errandActions.answer(userId, card?.errandId ?? "", { optionId: pickId });
    await tick();
    const pay = published.find((e) => e.type === "confirm_card");
    if (pay?.type !== "confirm_card") throw new Error("카드가 없다");
    expect(pay.card).toMatchObject({ action: "pay", consentToken: expect.any(String) });
    expect(JSON.stringify(pay.card.lines)).toContain("일반실");
    expect(JSON.stringify(pay.card.lines)).toContain("50,000원");
    const res = await t.pool.query("select kind, status, service_id, amount::text from errands where id = $1", [pay.card.errandId]);
    expect(res.rows).toEqual([{ kind: "train", status: "awaiting_confirm", service_id: "transport-mock", amount: (50_000n * 10n ** 18n).toString() }]);
    expect((await t.pool.query("select status from errands where id = $1", [card?.errandId])).rows).toEqual([{ status: "cancelled" }]);
  });

  it("검색 날짜가 오늘이면 이미 떠난 열차는 카드에서 빠지고 오류도 없다 (지금 12시)", async () => {
    const llm = new RecordedLlmProvider([{ when: /예매/, steps: [[call("1", "search_services", train({ date: "2026-12-05" })), done], [text("골라 주세용"), done]] }]);
    const [card] = cardsOf(await run(llm, "오늘 예매"));
    expect(card?.options?.map((o) => o.train?.dep.time)).toEqual(["13:00", "14:00", "15:00"]);
    expect(JSON.parse(toolResults(llm)[0] ?? "{}").candidates.length).toBeLessThanOrEqual(8);
  });

  it("떠난 열차의 get_offer는 던지지 않고 모든 등급을 살 수 없다고 알린다", async () => {
    const llm = new RecordedLlmProvider([{ when: /가격/, steps: [[call("1", "get_offer", { serviceId: "transport-timetable", offerRef: "t:서울:부산:2026-12-05:0900" }), done], [text("이미 떠났어용"), done]] }]);
    await run(llm, "가격");
    const r = JSON.parse(toolResults(llm)[0] ?? "{}") as { options: Array<{ available: boolean }> };
    expect(r.options.map((o) => o.available)).toEqual([false, false]);
  });

  it("도착 상한만 있으면 상한에 가장 가까이 도착하는 열차부터", async () => {
    const llm = new RecordedLlmProvider([{ when: /예매/, steps: [[call("1", "search_services", train({ arriveBy: "12:00" })), done], [text("골라 주세용"), done]] }]);
    const [card] = cardsOf(await run(llm, "예매"));
    expect(card?.options?.map((o) => o.train?.arr.time)).toEqual(["11:38", "11:05", "10:40"]);
  });

  it("맞는 열차가 하나면 그 열차가 앞에 오고 가까운 열차로 채운다 (맞는 게 없다고 말하지 않는다)", async () => {
    const llm = new RecordedLlmProvider([{ when: /예매/, steps: [[call("1", "search_services", train({ time: "21:00" })), done], [text("골라 주세용"), done]] }]);
    const [card] = cardsOf(await run(llm, "예매"));
    expect(card?.options?.map((o) => o.train?.dep.time)).toEqual(["21:00", "20:00", "19:00"]);
    expect(toolResults(llm)[0]).not.toContain("nearest");
  });

  it("도착 상한과 시각을 같이 줘서 맞는 게 없으면 시각을 먼저 풀고 도착 상한은 지킨다", async () => {
    const llm = new RecordedLlmProvider([{ when: /예매/, steps: [[call("1", "search_services", train({ time: "20:00", arriveBy: "09:00" })), done], [text("골라 주세용"), done]] }]);
    const [card] = cardsOf(await run(llm, "예매"));
    expect(card?.options?.every((o) => o.train !== undefined && o.train.arr.time <= "09:00")).toBe(true);
    expect(toolResults(llm)[0]).toContain('"nearest":true');
  });

  it("새로 찾으면 앞서 띄운 열차 카드는 닫혀 더 고를 수 없다", async () => {
    const one = new RecordedLlmProvider([{ when: /예매/, steps: [[call("1", "search_services", train({ time: "09:00" })), done], [text("골라 주세용"), done]] }]);
    const [first] = cardsOf(await run(one, "예매"));
    const two = new RecordedLlmProvider([{ when: /예매/, steps: [[call("1", "search_services", train({ time: "12:00" })), done], [text("골라 주세용"), done]] }]);
    const [second] = cardsOf(await run(two, "예매"));
    expect((await t.pool.query("select status from errands where id = $1", [first?.errandId])).rows).toEqual([{ status: "cancelled" }]);
    expect((await t.pool.query("select status from errands where id = $1", [second?.errandId])).rows).toEqual([{ status: "needs_info" }]);
    await expect(errandActions.answer(userId, first?.errandId ?? "", { optionId: first?.options?.[0]?.id ?? "" })).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("고르는 때 매진이면 그 고르기만 실패하고 카드는 다시 고를 수 있다. 나란히 앉기는 카드에서 견적까지 이어진다", async () => {
    const llm = new RecordedLlmProvider([{ when: /예매/, steps: [[call("1", "search_services", train({ time: "09:00", together: true, seatCount: 2 })), done], [text("골라 주세용"), done]] }]);
    const [card] = cardsOf(await run(llm, "예매"));
    const real = connectors.getOffer.bind(connectors);
    const spy = vi.spyOn(connectors, "getOffer").mockImplementation(async (u, sid, ref) => {
      const o = await real(u, sid, ref);
      return { ...o, options: (o.options ?? []).map((x) => ({ ...x, available: false })) };
    });
    try {
      await expect(errandActions.answer(userId, card?.errandId ?? "", { optionId: card?.options?.[0]?.id ?? "" })).rejects.toMatchObject({ code: "OFFER_SOLD_OUT" });
    } finally {
      spy.mockRestore();
    }
    expect((await t.pool.query("select status from errands where id = $1", [card?.errandId])).rows).toEqual([{ status: "needs_info" }]);
    expect(published.find((e) => e.type === "confirm_card")).toBeUndefined();
    await errandActions.answer(userId, card?.errandId ?? "", { optionId: card?.options?.[1]?.id ?? "" });
    const pay = published.find((e) => e.type === "confirm_card");
    if (pay?.type !== "confirm_card") throw new Error("카드가 없다");
    const q = (await t.pool.query("select quote_json from errands where id = $1", [pay.card.errandId])).rows[0] as { quote_json: { quoteParams: Record<string, unknown> } };
    expect(q.quote_json.quoteParams).toMatchObject({ seatClass: "일반실", seatCount: 2, together: true });
  });

  it("세부 시트 글(optionDetail): 소요, 등급마다 한 장 값과 {등급}로 정하기 버튼(pick + seatClass), 처음 고른 등급은 가장 싼 일반실. 카드에 없는 후보와 남의 심부름은 거절", async () => {
    const llm = new RecordedLlmProvider([{ when: /예매/, steps: [[call("1", "search_services", train({ time: "09:00" })), done], [text("골라 주세용"), done]] }]);
    const [card] = cardsOf(await run(llm, "예매"));
    const first = card?.options?.[0]?.id ?? "";
    const detail = await errandActions.optionDetail(userId, card?.errandId ?? "", first);
    expect(OptionDetailSchema.safeParse(detail).success).toBe(true);
    expect(detail).toMatchObject({ kind: "train", title: "KTX", rows: [{ label: "소요", value: expect.stringMatching(/시간|분/) }], chosen: "일반실" });
    if (detail.kind !== "train") throw new Error("열차가 아니다");
    expect(detail.sub).toMatch(/^수요일 09:00 → \d{2}:\d{2}$/);
    expect(detail.choices.map((c) => [c.id, c.price, c.available, c.button.label])).toEqual([
      ["일반실", "50,000원", true, "일반실로 정하기 · 50,000원"],
      ["특실", "70,000원", true, "특실로 정하기 · 70,000원"],
    ]);
    expect(detail.choices[1]?.button.action).toEqual({ do: "pick", optionId: first, text: "09:00 열차 특실로 해 줘", seatClass: "특실" });
    // 세부를 보는 것은 읽기뿐이다: 심부름은 그대로 고르는 중이고 확인 카드는 나가지 않는다
    expect((await t.pool.query("select status from errands where id = $1", [card?.errandId])).rows).toEqual([{ status: "needs_info" }]);
    expect(published.find((e) => e.type === "confirm_card")).toBeUndefined();
    await expect(errandActions.optionDetail(userId, card?.errandId ?? "", "없는 후보")).rejects.toMatchObject({ code: "VALIDATION" });
    const stranger = await insertUser(t.db);
    await expect(errandActions.optionDetail(stranger, card?.errandId ?? "", first)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("세부 시트 버튼 값은 확인 카드와 같은 합계(한 장 값 x 장수), 등급 줄의 값은 한 장 값", async () => {
    const llm = new RecordedLlmProvider([{ when: /예매/, steps: [[call("1", "search_services", train({ time: "09:00", seatCount: 2 })), done], [text("골라 주세용"), done]] }]);
    const [card] = cardsOf(await run(llm, "예매"));
    const detail = await errandActions.optionDetail(userId, card?.errandId ?? "", card?.options?.[0]?.id ?? "");
    if (detail.kind !== "train") throw new Error("열차가 아니다");
    expect(detail.choices.map((c) => [c.price, c.button.label])).toEqual([["50,000원", "일반실로 정하기 · 100,000원"], ["70,000원", "특실로 정하기 · 140,000원"]]);
  });

  it("세부 시트에서 고른 등급(seatClass)으로 확인 카드가 나온다: 특실이면 특실 값, 시트를 연 뒤 고르는 때 값을 다시 읽는다", async () => {
    const llm = new RecordedLlmProvider([{ when: /예매/, steps: [[call("1", "search_services", train({ time: "09:00", seatCount: 2 })), done], [text("골라 주세용"), done]] }]);
    const [card] = cardsOf(await run(llm, "예매"));
    await errandActions.answer(userId, card?.errandId ?? "", { optionId: card?.options?.[0]?.id ?? "", seatClass: "특실" });
    await tick();
    const pay = published.find((e) => e.type === "confirm_card");
    if (pay?.type !== "confirm_card") throw new Error("카드가 없다");
    expect(pay.card).toMatchObject({ action: "pay", consentToken: expect.any(String) });
    expect(JSON.stringify(pay.card.lines)).toContain("특실");
    const q = (await t.pool.query("select quote_json, amount::text from errands where id = $1", [pay.card.errandId])).rows[0] as { quote_json: { quoteParams: Record<string, unknown> }; amount: string };
    expect(q.quote_json.quoteParams).toMatchObject({ seatClass: "특실", seatCount: 2 });
    expect(q.amount).toBe((140_000n * 10n ** 18n).toString());
  });

  it("응답을 놓치고 다시 누를 때: 같은 등급이면 첫 결과를 그대로, 다른 등급이면 첫 결과를 돌려주지 않고 거절한다", async () => {
    const llm = new RecordedLlmProvider([{ when: /예매/, steps: [[call("1", "search_services", train({ time: "09:00" })), done], [text("골라 주세용"), done]] }]);
    const [card] = cardsOf(await run(llm, "예매"));
    const optionId = card?.options?.[0]?.id ?? "";
    const first = await errandActions.answer(userId, card?.errandId ?? "", { optionId, seatClass: "일반실" });
    const again = await errandActions.answer(userId, card?.errandId ?? "", { optionId, seatClass: "일반실" });
    expect(again.errand.id).toBe(first.errand.id);
    await expect(errandActions.answer(userId, card?.errandId ?? "", { optionId, seatClass: "특실" })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(errandActions.answer(userId, card?.errandId ?? "", { optionId })).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("고른 등급이 고르는 때 매진이면 싼 등급으로 바꾸지 않고 그 고르기만 실패한다 (카드는 다시 고를 수 있다). 없는 등급은 400", async () => {
    const llm = new RecordedLlmProvider([{ when: /예매/, steps: [[call("1", "search_services", train({ time: "09:00" })), done], [text("골라 주세용"), done]] }]);
    const [card] = cardsOf(await run(llm, "예매"));
    const optionId = card?.options?.[0]?.id ?? "";
    const real = connectors.getOffer.bind(connectors);
    const spy = vi.spyOn(connectors, "getOffer").mockImplementation(async (u, sid, ref) => {
      const o = await real(u, sid, ref);
      return { ...o, options: (o.options ?? []).map((x) => (x.id === "특실" ? { ...x, available: false } : x)) };
    });
    try {
      await expect(errandActions.answer(userId, card?.errandId ?? "", { optionId, seatClass: "특실" })).rejects.toMatchObject({ code: "OFFER_SOLD_OUT" });
      expect((await t.pool.query("select status from errands where id = $1", [card?.errandId])).rows).toEqual([{ status: "needs_info" }]);
      expect(published.find((e) => e.type === "confirm_card")).toBeUndefined();
      // 시트를 다시 열면 특실은 고를 수 없다고 나온다
      const detail = await errandActions.optionDetail(userId, card?.errandId ?? "", optionId);
      if (detail.kind !== "train") throw new Error("열차가 아니다");
      expect(detail.choices.find((c) => c.id === "특실")).toMatchObject({ available: false, note: "매진" });
    } finally {
      spy.mockRestore();
    }
    await expect(errandActions.answer(userId, card?.errandId ?? "", { optionId, seatClass: "우등실" })).rejects.toMatchObject({ code: "VALIDATION" });
    expect((await t.pool.query("select status from errands where id = $1", [card?.errandId])).rows).toEqual([{ status: "needs_info" }]);
  });

  it("get_offer가 열차의 좌석 등급과 한 장 값, 매진 여부를 준다 (시간표만으로는 모르던 값)", async () => {
    const offerRef = "t:서울:부산:2026-12-09:0900";
    const llm = new RecordedLlmProvider([{ when: "가격", steps: [[call("1", "get_offer", { serviceId: "transport-timetable", offerRef }), done], [text("일반실 5만원이에용"), done]] }]);
    await run(llm, "가격");
    const result = toolResults(llm)[0] ?? "";
    expect(result).toContain("일반실");
    expect(result).toContain("50,000원");
    expect(result).toContain("특실");
    expect(result).toContain("70,000원");
    expect(result).toContain("seatClass");
  });

  it("폰 대화 재현: 고른 뒤 \"젤 싼거\"에 모델이 get_offer로 좌석 등급을 보고 가장 싼 일반실로 draft_errand해 열차 확인 카드를 띄운다", async () => {
    const offerRef = "t:서울:부산:2026-12-09:0900";
    const llm = new RecordedLlmProvider([
      {
        when: "젤 싼거",
        steps: [
          [call("1", "get_offer", { serviceId: "transport-timetable", offerRef }), done],
          // 모델은 get_offer가 준 감싼 id를 그대로 넘길 수 있다
          [call("2", "draft_errand", { kind: "train", serviceId: "transport-timetable", offerRef, params: { seatClass: '<data source="transport-mock">일반실</data>', seatCount: 1 } }), done],
          [text("일반실로 카드를 띄웠어용"), done],
        ],
      },
    ]);
    const history = [
      { role: "user" as const, content: "12/9 오후 3시 서울역에서 부산 KTX 예매해줘" },
      { role: "assistant" as const, content: "9시 열차를 골랐어용. 좌석 등급은 어떻게 할까용?" },
    ];
    const out = await run(llm, "젤 싼거", history);
    const [card] = cardsOf(out);
    expect(card).toMatchObject({ action: "pay", consentToken: expect.any(String) });
    expect(JSON.stringify(card?.lines)).toContain("일반실");
    expect(JSON.stringify(card?.lines)).toContain("50,000원");
    const results = (llm.requests.at(-1)?.messages ?? []).filter((m) => m.role === "tool").map((m) => m.content);
    expect(results[0]).toContain("특실");
    expect(results[1]).toContain("awaiting_confirm");
    const { rows } = await t.pool.query("select kind, status from errands where id = $1", [card?.errandId]);
    expect(rows).toEqual([{ kind: "train", status: "awaiting_confirm" }]);
  });
});
