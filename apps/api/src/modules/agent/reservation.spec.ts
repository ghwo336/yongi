import { idleMarket } from "../../../test/agent-market";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { Logger } from "@nestjs/common";
import type { Candidate } from "@yongi/connectors";
import { ConfirmCardSchema } from "@yongi/shared";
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
import { AgentFollowUps } from "./follow-ups";
import type { AgentTurnEvent } from "./agent.service";
import type { LlmChunk, LlmProvider } from "./llm/llm-provider";
import { RecordedLlmProvider } from "./llm/recorded-llm.provider";
import { buildAgentTools } from "./tools/index";
import { unknownLimits } from "./tools/get-limits.tool";
import { AgentToolRegistry } from "./tools/registry";
import type { ToolDeps } from "./tools/tool";
import { hourText, whenText } from "./tools/reservation-flow";

const call = (id: string, name: string, input: unknown): LlmChunk => ({ type: "tool_call", id, name, input });
const text = (t: string): LlmChunk => ({ type: "text", text: t });
const done: LlmChunk = { type: "done" };
// 2026-12-05 12:00 KST (토요일). 예약일은 내일 19:00
const NOW = Date.UTC(2026, 11, 5, 3, 0, 0);
const TOMORROW_7PM = Date.UTC(2026, 11, 6, 10, 0, 0);

async function drain(it: AsyncIterable<AgentTurnEvent>): Promise<AgentTurnEvent[]> {
  const out: AgentTurnEvent[] = [];
  for await (const e of it) out.push(e);
  return out;
}

describe("예약 흐름: 후보 카드, 고르기, 전화로 확인, 자리 없음 (실제 Postgres, 목 연결, 녹화 모델)", () => {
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
  const registrar = { get deps(): ToolDeps { return deps; } };
  const followUps = (llm: LlmProvider = new RecordedLlmProvider([])): AgentFollowUps => new AgentFollowUps(registrar as never, service(llm), events);
  const cardsOf = (es: AgentTurnEvent[]): ConfirmCard[] => es.flatMap((e) => (e.type === "card" ? [e.card] : []));
  const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 25));
  const toolResults = (llm: RecordedLlmProvider): string[] => (llm.requests.at(-1)?.messages ?? []).filter((m) => m.role === "tool").map((m) => m.content);

  const searchInput = { kind: "reservation", constraints: { area: "강남역", date: "2026-12-06", time: "19:00", partySize: 4 } };

  it("후보가 둘 이상이면 후보 카드(ReserveOptions)를 띄운다. 카드는 후보 고르기용 심부름(needs_info)에 붙는다", async () => {
    const llm = new RecordedLlmProvider([{ when: "예약", steps: [[call("1", "search_services", searchInput), done], [text("골라 주세용"), done]] }]);
    const events1 = await drain(service(llm as unknown as LlmProvider).runTurn(userId, { kind: "user_message", text: "예약" }, []));
    const [card] = cardsOf(events1);
    expect(ConfirmCardSchema.safeParse(card).success).toBe(true);
    expect(card).toMatchObject({ action: "none", say: "강남역 근처 두 곳 찾았어용. 어디로 할까용?" });
    expect(card?.options?.map((o) => [o.title, o.sub, o.strong])).toEqual([
      ["강남 화로", "일요일 7시, 4명 자리 있음", "보증금 20,000원"],
      ["역삼 숯불집", "일요일 7시, 4명 자리 있음", "보증금 30,000원"],
    ]);
    expect(card?.options?.[0]?.button).toMatchObject({ action: { do: "pick", text: "강남 화로로 해 줘" } });
    expect(toolResults(llm)[0]).toContain("optionsCard");
    const { rows } = await t.pool.query("select kind, status from errands where id = $1", [card?.errandId]);
    expect(rows).toEqual([{ kind: "reservation", status: "needs_info" }]);
  });

  it("보증금 0원 가게는 후보 카드에서 빼고 모델에 알린다 (Q-69)", async () => {
    const real = (await connectors.search(userId, { kind: "reservation", constraints: { area: "강남역", date: "2026-12-06", time: "19:00", partySize: 4 } })) as Candidate[];
    const zero: Candidate = { ...(real[0] as Candidate), offerRef: "nonhyeon-gogi@2026-12-06", title: { source: "reservation-mock", text: "논현 고기상회" }, priceAokrw: 0n };
    const spy = vi.spyOn(connectors, "search").mockResolvedValue([...real, zero]);
    try {
      const llm = new RecordedLlmProvider([{ when: "예약", steps: [[call("1", "search_services", searchInput), done], [text("골라 주세용"), done]] }]);
      const [card] = cardsOf(await drain(service(llm as unknown as LlmProvider).runTurn(userId, { kind: "user_message", text: "예약" }, [])));
      expect(card?.options?.map((o) => o.title)).toEqual(["강남 화로", "역삼 숯불집"]);
      expect(toolResults(llm)[0]).toContain('"omittedZeroDeposit":1');
    } finally {
      spy.mockRestore();
    }
  });

  it("카드 상한(둘)에 걸려 후보 카드가 버려져도 찾은 후보는 모델에 그대로 가고, 카드에 딸린 후보 고르기 심부름은 닫힌다", async () => {
    const llm = new RecordedLlmProvider([{ when: /예약/, steps: [[call("1", "ask_user", { question: "a" }), call("2", "ask_user", { question: "b" }), call("3", "search_services", searchInput), done], [text("골라 주세용"), done]] }]);
    const out = await drain(service(llm as unknown as LlmProvider).runTurn(userId, { kind: "user_message", text: "예약" }, []));
    expect(cardsOf(out)).toHaveLength(0);
    const third = JSON.parse(toolResults(llm)[2] ?? "{}") as { candidates?: unknown[]; cardDropped?: boolean };
    expect(third.cardDropped).toBe(true);
    expect(third.candidates?.length).toBeGreaterThan(0);
    expect((await t.pool.query("select status from errands where user_id = $1 and kind = 'reservation'", [userId])).rows).toEqual([{ status: "cancelled" }]);
  });

  it("후보를 고르면(errand.answered pick) 그 후보로 예약을 잡고 보증금 확인 카드를 대화로 보낸다. 후보 고르기용 심부름은 닫힌다", async () => {
    const llm = new RecordedLlmProvider([{ when: "예약", steps: [[call("1", "search_services", searchInput), done], [text("골라 주세용"), done]] }]);
    const [card] = cardsOf(await drain(service(llm as unknown as LlmProvider).runTurn(userId, { kind: "user_message", text: "예약" }, [])));
    const pickId = card?.options?.[1]?.id ?? "";
    await followUps().onAnswered({ userId, errandId: card?.errandId ?? "", answer: { optionId: pickId } });
    await tick();
    const pay = published.find((e) => e.type === "confirm_card");
    if (pay?.type !== "confirm_card") throw new Error("카드가 없다");
    expect(pay.card).toMatchObject({ action: "pay", consentToken: expect.any(String) });
    expect(JSON.stringify(pay.card.lines)).toContain("30,000원");
    const res = await t.pool.query("select kind, status, service_id, amount::text from errands where id = $1", [pay.card.errandId]);
    expect(res.rows).toEqual([{ kind: "reservation", status: "awaiting_confirm", service_id: "reservation-mock", amount: (30_000n * 10n ** 18n).toString() }]);
    expect((await t.pool.query("select status from errands where id = $1", [card?.errandId])).rows).toEqual([{ status: "cancelled" }]);
  });

  it("후보 대신 글로 답하면(errand.answered text) 에이전트 차례를 다시 돌리고 나온 말을 싣는다 (방금 보여 준 후보가 앞에 붙는다)", async () => {
    const first = new RecordedLlmProvider([{ when: "예약", steps: [[call("1", "search_services", searchInput), done], [text("골라 주세용"), done]] }]);
    const [card] = cardsOf(await drain(service(first as unknown as LlmProvider).runTurn(userId, { kind: "user_message", text: "예약" }, [])));
    const second = new RecordedLlmProvider([{ when: "아니 역삼으로 해 줘", chunks: [text("역삼으로 알아볼게용"), done] }]);
    await followUps(second as unknown as LlmProvider).onAnswered({ userId, errandId: card?.errandId ?? "", answer: { text: "아니 역삼으로 해 줘" } });
    expect(published.find((e) => e.type === "say")).toMatchObject({ text: "역삼으로 알아볼게용" });
    expect(JSON.stringify(second.requests[0]?.messages)).toContain("yeoksam-sutbul");
  });

  it("draft_errand 예약: 자리를 잡고(보류) 보증금 카드를 낸다", async () => {
    const llm = new RecordedLlmProvider([{ when: "예약", steps: [[call("1", "draft_errand", { kind: "reservation", serviceId: "reservation-mock", offerRef: "gangnam-hwaro@2026-12-06", params: { startAtMs: TOMORROW_7PM, partySize: 4 } }), done], [text("카드를 띄웠어용"), done]] }]);
    const [card] = cardsOf(await drain(service(llm as unknown as LlmProvider).runTurn(userId, { kind: "user_message", text: "예약" }, [])));
    expect(card).toMatchObject({ action: "pay" });
    expect(jobs.enqueue).toHaveBeenCalled();
  });

  it("전화로 확인하는 가게: 전화 확인 카드를 띄우고(예약은 planning, 전화 심부름이 이어준다), 통화가 끝나면 이어가는 길을 부른다. 전화가 안 되면 예약을 접는다", async () => {
    const found = (await connectors.search(userId, { kind: "reservation", constraints: { area: "테스트", date: "2026-12-06", time: "19:00", partySize: 2 } })) as Candidate[];
    const shop = found[0];
    expect(shop?.confirmBy).toBe("call");
    await calls.createNumber({ label: "테스트 전화 확인 가게", e164: "+82212345678", purpose: "shop", placeRef: shop?.placeRef ?? "x" }, "시험");
    const llm = new RecordedLlmProvider([{ when: "예약", steps: [[call("1", "draft_errand", { kind: "reservation", serviceId: "reservation-mock", offerRef: shop?.offerRef, params: { startAtMs: TOMORROW_7PM, partySize: 2 } }), done], [text("전화로 확인해용"), done]] }]);
    const [card] = cardsOf(await drain(service(llm as unknown as LlmProvider).runTurn(userId, { kind: "user_message", text: "예약" }, [])));
    expect(card).toMatchObject({ action: "call" });
    expect(card?.lines[1]).toMatchObject({ label: "물어볼 것", value: expect.stringContaining("2명 자리가 있는지") });
    const callErrand = (await t.pool.query("select id, kind, parent_id from errands where id = $1", [card?.errandId])).rows[0] as { id: string; kind: string; parent_id: string };
    expect(callErrand.kind).toBe("call_shop");
    expect((await t.pool.query("select status from errands where id = $1", [callErrand.parent_id])).rows).toEqual([{ status: "planning" }]);

    // 통화가 끝나면 errand-actions의 이어가는 길을 부른다 (길이 아직 없으면 이어가지 않는다)
    const hook = vi.fn(async () => ({ card: { errandId: callErrand.parent_id, action: "pay", variant: "pay", say: "보증금 카드", lines: [], notes: [] } as unknown as ConfirmCard }));
    (errandActions as unknown as { draftReservationAfterCall: typeof hook }).draftReservationAfterCall = hook;
    const ended = { callRef: "c", seq: 1, atMs: NOW, type: "ended", reason: "completed", durationSec: 30 } as const;
    await followUps().onCallEvent({ callRef: "c", errandId: callErrand.id, userId, event: ended });
    await tick();
    expect(hook).toHaveBeenCalledWith(userId, callErrand.parent_id);
    expect(published.find((e) => e.type === "confirm_card")).toMatchObject({ card: { say: "보증금 카드" } });
    // 전화가 안 받혔다: 예약을 접는다
    await followUps().onCallEvent({ callRef: "c", errandId: callErrand.id, userId, event: { ...ended, reason: "no_answer" } });
    expect((await t.pool.query("select status from errands where id = $1", [callErrand.parent_id])).rows).toEqual([{ status: "cancelled" }]);
    delete (errandActions as unknown as { draftReservationAfterCall?: unknown }).draftReservationAfterCall;
  });

  it("전화 확인 카드가 멈춘 뒤에 끝나면 전화 심부름과 부모 예약을 둘 다 그만둔다 (예약이 planning에 남지 않는다, DR-94)", async () => {
    const found = (await connectors.search(userId, { kind: "reservation", constraints: { area: "테스트", date: "2026-12-06", time: "19:00", partySize: 2 } })) as Candidate[];
    const shop = found[0];
    await calls.createNumber({ label: "테스트 전화 확인 가게 2", e164: "+82212345679", purpose: "shop", placeRef: shop?.placeRef ?? "x" }, "시험");
    const abort = new AbortController();
    const original = calls.resolveTarget.bind(calls);
    const spy = vi.spyOn(calls, "resolveTarget").mockImplementationOnce(async (ref) => {
      abort.abort(); // 도구가 도는 중에 멈추기가 왔다
      return original(ref);
    });
    const llm = new RecordedLlmProvider([{ when: "예약", steps: [[call("1", "draft_errand", { kind: "reservation", serviceId: "reservation-mock", offerRef: shop?.offerRef, params: { startAtMs: TOMORROW_7PM, partySize: 2 } }), done], [text("전화로 확인해용"), done]] }]);
    const out = await drain(service(llm as unknown as LlmProvider).runTurn(userId, { kind: "user_message", text: "예약" }, [], { signal: abort.signal }));
    spy.mockRestore();
    expect(cardsOf(out)).toEqual([]); // 멈춘 뒤의 카드는 내보내지 않는다
    const rows = (await t.pool.query("select kind, status from errands where user_id = $1 and kind in ('call_shop', 'reservation') order by kind", [userId])).rows;
    expect(rows.filter((r: { status: string }) => r.status === "cancelled").length).toBeGreaterThanOrEqual(2);
    expect(rows.some((r: { status: string }) => r.status === "planning")).toBe(false);
  });

  it("전화 확인 가게인데 번호 목록에 없으면 카드를 만들지 않고 알린다", async () => {
    const found = (await connectors.search(userId, { kind: "reservation", constraints: { area: "테스트", date: "2026-12-06", time: "19:00", partySize: 2 } })) as Candidate[];
    const llm = new RecordedLlmProvider([{ when: "예약", steps: [[call("1", "draft_errand", { kind: "reservation", serviceId: "reservation-mock", offerRef: found[0]?.offerRef, params: { startAtMs: TOMORROW_7PM, partySize: 2 } }), done], [text("못 걸어용"), done]] }]);
    const events1 = await drain(service(llm as unknown as LlmProvider).runTurn(userId, { kind: "user_message", text: "예약" }, []));
    expect(cardsOf(events1)).toHaveLength(0);
    expect(toolResults(llm)[0]).toContain("CALL_NUMBER_NOT_ALLOWED");
  });

  it("자리 없음: 원한 시간에 자리가 없으면 되는 가장 가까운 시간으로 대안 카드(ReserveNoSeat)를 낸다. 시간 글은 서버가 만든다", async () => {
    const alt = vi.spyOn(errandActions, "draftReservationAlternative");
    try {
      const wanted = Date.UTC(2026, 11, 6, 11, 0, 0); // 20:00 KST: 목에는 19:00만 있다
      const llm = new RecordedLlmProvider([{ when: "예약", steps: [[call("1", "draft_errand", { kind: "reservation", serviceId: "reservation-mock", offerRef: "gangnam-hwaro@2026-12-06", params: { startAtMs: wanted, partySize: 4 } }), done], [text("대안이에용"), done]] }]);
      const [card] = cardsOf(await drain(service(llm as unknown as LlmProvider).runTurn(userId, { kind: "user_message", text: "예약" }, [])));
      expect(alt).toHaveBeenCalledWith(expect.objectContaining({ noSeat: { wantedHourText: "8시", altHourText: "7시" } }));
      expect(card).toMatchObject({ action: "pay" });
      expect(toolResults(llm)[0]).toContain("noSeat");
    } finally {
      alt.mockRestore();
    }
  });

  it("자리 없음인데 같은 날 되는 시간도 없으면 카드 없이 알린다 (다른 날이나 다른 가게를 권한다)", async () => {
    const real = connectors.getOffer.bind(connectors);
    const spy = vi.spyOn(connectors, "getOffer").mockImplementation(async (...a) => ({ ...(await real(...a)), options: [] }));
    try {
      const wanted = Date.UTC(2026, 11, 6, 11, 0, 0);
      const llm = new RecordedLlmProvider([{ when: "예약", steps: [[call("1", "draft_errand", { kind: "reservation", serviceId: "reservation-mock", offerRef: "gangnam-hwaro@2026-12-06", params: { startAtMs: wanted, partySize: 4 } }), done], [text("없어용"), done]] }]);
      const events1 = await drain(service(llm as unknown as LlmProvider).runTurn(userId, { kind: "user_message", text: "예약" }, []));
      expect(cardsOf(events1)).toHaveLength(0);
      expect(toolResults(llm)[0]).toContain("OFFER_SOLD_OUT");
    } finally {
      spy.mockRestore();
    }
  });

  it("시간 글: 7시, 7시 반, 일요일 7시", () => {
    expect(hourText(TOMORROW_7PM)).toBe("7시");
    expect(hourText(TOMORROW_7PM + 30 * 60_000)).toBe("7시 반");
    expect(whenText(TOMORROW_7PM)).toBe("일요일 7시");
  });
});
