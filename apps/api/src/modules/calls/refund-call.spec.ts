import { EventEmitter2 } from "@nestjs/event-emitter";
import { Logger } from "@nestjs/common";
import { CallStartBodySchema, ConfirmCardSchema } from "@yongi/shared";
import type { CallEvent, ChatEvent } from "@yongi/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { maskShared } from "./share-catalog";
import { FakeBridge, makeCallsKit, pushes } from "../../../test/calls-kit";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { EVENTS } from "../../common/events";
import type { ChatPublishEvent } from "../../common/events";
import { CardsService } from "../cards/cards.service";
import { ConsentRepository } from "../consent/consent.repository";
import { ConsentService } from "../consent/consent.service";
import { ErrandsRepository } from "../errands/errands.repository";
import { ErrandsService } from "../errands/errands.service";
import { JobsService } from "../jobs/jobs.service";
import { testConfig } from "../../../test/config";
import { CALL_LIMITS } from "./call-limits";
import type { CallsService} from "./calls.service";
import { displayNumber } from "./calls.service";
import type { RefundCallService } from "./refund-call.service";
import { JOB_REFUND_CHECK, parsePromisedDate } from "./refund-call.service";

// 2026-12-05 12:00 KST
const NOON = Date.UTC(2026, 11, 5, 3, 0, 0);
const CS_E164 = "+82215881234";
const USER_PHONE = "+821099998888";
const BOOKING = "AB12CD";
const BIRTH = "1990-04-05";

describe("고객센터 환불 전화 (실제 Postgres, 가짜 브리지가 보내는 사건 순서)", () => {
  let t: TestDb;
  let userId: string;
  const clock = { now: NOON, nowMs(): number { return this.now; } };
  let events: EventEmitter2;
  let published: ChatEvent[];
  let bridge: FakeBridge;
  let calls: CallsService;
  let refund: RefundCallService;
  let errands: ErrandsService;
  let cards: CardsService;
  let consent: ConsentService;
  const enqueue = vi.fn(async () => true);
  const user = { displayName: "호재", yongiName: "꽃용이", species: "flower", serverPaused: false };
  const users = { get: async () => user, walletOf: async () => "0x" + "00".repeat(20), getPhoneForHandoff: async () => USER_PHONE, isServerPaused: async () => false };
  let csNumberId: string;

  beforeAll(async () => {
    Logger.overrideLogger(false);
    t = await createTestDb();
    userId = await insertUser(t.db, { displayName: "호재", yongiName: "꽃용이" });
  });
  afterAll(async () => {
    await t.drop();
  });

  beforeEach(async () => {
    clock.now = NOON;
    events = new EventEmitter2();
    published = [];
    pushes.length = 0;
    events.on(EVENTS.chatPublish, (e: ChatPublishEvent) => published.push(e.event));
    bridge = new FakeBridge(() => clock.now);
    enqueue.mockClear();
    const jobs = new JobsService(testConfig({ databaseUrl: t.url }));
    errands = new ErrandsService(new ErrandsRepository(t.db), events);
    consent = new ConsentService(new ConsentRepository(t.db), testConfig(), clock, jobs);
    cards = new CardsService(consent, users as never, clock);
    ({ calls, refund } = makeCallsKit({ t, clock, errands, cards, consent, users, jobs: { register: vi.fn(), enqueue }, events, bridge }));
    await t.pool.query("delete from call_lines");
    await t.pool.query("delete from calls");
    await t.pool.query("delete from allowed_numbers");
    csNumberId = (await calls.createNumber({ label: "항공사 고객센터", e164: CS_E164, purpose: "refund", placeRef: "place-cs" }, "시험")).id;
    await calls.createNumber({ label: "내 폰", e164: USER_PHONE, purpose: "handoff" }, "시험");
  });

  const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 25));
  const lives = () => published.flatMap((e) => (e.type === "live_card" ? [e.live] : []));
  const confirmCards = () => published.flatMap((e) => (e.type === "confirm_card" ? [e.card] : []));

  async function draft(share: { key: "name" | "reservationNumber" | "birthDate"; value: string }[] = [{ key: "reservationNumber", value: BOOKING }, { key: "name", value: "호재" }], handoff = true): Promise<{ errandId: string; token: string }> {
    const created = await errands.create({
      userId,
      kind: "call_refund",
      quote: { call: { placeRef: "place-cs", numberId: csNumberId, label: "항공사 고객센터", numberDisplay: displayNumber(CS_E164), mode: "support", purpose: "취소한 항공권 환불", questions: [], share: calls.sealShare(share), handoff } },
      source: "server",
    });
    await errands.applyEvent(created.id, { type: "card_issued", source: "server" });
    const card = await cards.callConfirm(await errands.get(userId, created.id));
    return { errandId: created.id, token: card.consentToken ?? "" };
  }

  async function started(shared: string[] = ["reservationNumber", "name"], share?: Parameters<typeof draft>[0]): Promise<{ errandId: string; callRef: string }> {
    const { errandId, token } = await draft(share);
    const res = await calls.confirmAndStart(userId, errandId, { consentToken: token, shared });
    if (res.next !== "call_started") throw new Error("걸리지 않았다: " + res.next);
    published.length = 0;
    return { errandId, callRef: res.callRef };
  }

  let seq = 0;
  const ev = (callRef: string, rest: Record<string, unknown>): CallEvent => ({ callRef, seq: ++seq, atMs: NOON + seq * 1000, ...rest }) as CallEvent;
  beforeEach(() => {
    seq = 0;
  });

  describe("RefundConfirm 카드와 확인", () => {
    it("보드 그대로: 말, 받는 곳, 부탁할 것, 체크 칸(이름만, 값은 안 보임), 본인 통화 줄, 버튼. 칸이 바뀌면 토큰이 맞지 않는다", async () => {
      const { errandId } = await draft();
      const errand = await errands.get(userId, errandId);
      const card = await cards.callConfirm(errand);
      expect(ConfirmCardSchema.safeParse(card).success).toBe(true);
      expect(card).toMatchObject({
        action: "call",
        say: "항공사 고객센터에 전화해서 환불 받아 볼게용. 이렇게 걸어도 될까용?",
        lines: [{ label: "받는 곳", value: "항공사 고객센터" }, { label: "부탁할 것", value: "취소한 항공권 환불" }],
        shareable: [{ key: "reservationNumber", label: "예약번호", on: true }, { key: "name", label: "이름", on: true }],
        notes: [{ text: "상담원이 본인 통화를 원하면 바로 넘겨 드릴게용", chain: false }],
        primary: { label: "걸어 줘", action: { do: "confirm" } },
        secondary: { label: "안 할래", action: { do: "decline" } },
        order: "primary-first",
      });
      expect(JSON.stringify(card)).not.toContain(BOOKING);
      const other = await draft([{ key: "reservationNumber", value: "ZZ9999" }]);
      expect(cards.callPayloadHash(errand)).not.toBe(cards.callPayloadHash(await errands.get(userId, other.errandId)));
      // 넘기기 번호가 없으면 본인 통화 줄을 약속하지 않는다
      const noHandoff = await draft(undefined, false);
      expect((await cards.callConfirm(await errands.get(userId, noHandoff.errandId))).notes).toEqual([]);
    });

    it("켠 항목만 계획에 들어간다: 값은 켠 것뿐, 환불 칸(접수번호, 환불 금액, 돌아오는 곳, 언제)이 질문에 붙고, 고객센터 상한, 넘기기 번호, 고정 첫마디", async () => {
      const { errandId, token } = await draft();
      const res = await calls.confirmAndStart(userId, errandId, { consentToken: token, shared: ["reservationNumber"] });
      expect(res.next).toBe("call_started");
      const plan = CallStartBodySchema.parse(JSON.parse(bridge.requests[0]?.body ?? "")).plan;
      expect(plan).toMatchObject({
        mode: "support",
        shareable: { reservationNumber: BOOKING },
        handoffTo: USER_PHONE,
        limits: { maxDurationSec: 900, maxHoldSec: 2400 },
        firstLine: "안녕하세요, 호재님 대신 전화드린 AI 비서 꽃용이예요.",
      });
      expect(plan.shareable).not.toHaveProperty("name");
      expect(plan.questions.map((q) => q.id)).toEqual(["ticket", "amount", "refund_to", "when"]);
      expect(bridge.requests[0]?.body).not.toContain("호재님 이름 값");
    });

    it("체크를 하나도 안 보내면 아무것도 말하지 않고(빈 shareable), 카드에 없는 항목을 보내면 거절한다 (통화는 안 걸린다)", async () => {
      const a = await draft();
      await calls.confirmAndStart(userId, a.errandId, { consentToken: a.token });
      expect(CallStartBodySchema.parse(JSON.parse(bridge.requests[0]?.body ?? "")).plan.shareable).toEqual({});
      const first = (await t.pool.query("select id from calls order by started_at limit 1")).rows[0] as { id: string };
      await calls.ingest([{ callRef: first.id, seq: 1, atMs: NOON, type: "ended", reason: "completed", durationSec: 10 }]);
      clock.now = NOON + CALL_LIMITS.sameNumberGapMs + 1000;
      const b = await draft();
      bridge.requests.length = 0;
      await expect(calls.confirmAndStart(userId, b.errandId, { consentToken: b.token, shared: ["birthDate"] })).rejects.toMatchObject({ code: "VALIDATION" });
      expect(bridge.requests).toHaveLength(0);
    });
  });

  describe("통화 중: 자동응답, 대기, 상담원", () => {
    it("자동응답 -> 번호 누름 -> 대기 -> 상담원 연결: 진행 카드가 보드대로 바뀌고 연결은 푸시한다. 누른 번호는 저장하지 않는다", async () => {
      const { errandId, callRef } = await started();
      await calls.ingest([ev(callRef, { type: "status", status: "dialing" }), ev(callRef, { type: "status", status: "ringing" }), ev(callRef, { type: "status", status: "ivr" })]);
      await tick();
      expect(lives().at(-1)).toMatchObject({ state: "waiting", title: "고객센터 기다리는 중", sub: "항공사 고객센터", actions: [{ label: "그만 기다릴래", action: { do: "hangup" } }] });
      expect(lives().at(-1)?.checks).toBeUndefined();
      await calls.ingest([ev(callRef, { type: "dtmf", digits: "2" }), ev(callRef, { type: "dtmf", digits: "1" }), ev(callRef, { type: "status", status: "on_hold" })]);
      await tick();
      expect(lives().at(-1)).toMatchObject({ state: "waiting", checks: [{ state: "pass", text: "자동응답에서 환불 메뉴 골랐어요" }, { state: "wait", text: "상담원 연결 기다리는 중" }] });
      expect(JSON.stringify((await t.pool.query("select summary_json from calls where id = $1", [callRef])).rows)).not.toContain('"2"');
      await calls.ingest([ev(callRef, { type: "status", status: "with_agent" }), ev(callRef, { type: "line", side: "other", text: "예약번호 말씀해 주시겠어요?" })]);
      await tick();
      expect(lives().at(-1)).toMatchObject({
        state: "calling",
        title: "상담원과 통화 중",
        sub: "항공사 고객센터",
        transcript: [{ side: "other", text: "예약번호 말씀해 주시겠어요?" }],
        handoff: { label: "상담원이 본인을 찾으면", button: { label: "내가 받을래", action: { do: "handoff" } } },
      });
      expect(pushes.filter((p) => p.kind === "call_connected")).toEqual([{ kind: "call_connected", key: callRef + ":with_agent", body: "상담원과 통화 중", deepLink: "yongi://errands/" + errandId }]);
      expect(await errands.get(userId, errandId)).toMatchObject({ status: "running", substep: "with_agent" });
    });

    it("그만 기다릴래: 끊기가 브리지에 닿고, 끝나면 통화 끝 카드 (user_hangup, 심부름 done)", async () => {
      const { errandId, callRef } = await started();
      await calls.ingest([ev(callRef, { type: "status", status: "on_hold" })]);
      bridge.requests.length = 0;
      await calls.hangup(userId, callRef);
      expect(bridge.requests.map((r) => r.path)).toEqual(["/calls/" + callRef + "/hangup"]);
      await calls.ingest([ev(callRef, { type: "ended", reason: "user_hangup", durationSec: 90 })]);
      await tick();
      expect(lives().at(-1)).toMatchObject({ state: "done", title: "고객센터 통화 끝", sub: "1분 30초" });
      expect(await errands.get(userId, errandId)).toMatchObject({ status: "done" });
    });
  });

  describe("통화 중 물음 (RefundAsk)", () => {
    const ask = (callRef: string, shareKey = "birthDate") => ev(callRef, { type: "ask_user", questionId: "q-birth", question: "본인 확인을 위해 생년월일 말씀해 주시겠어요?", shareKey });

    it("물음이 둘일 때 답은 사용자가 본 그 물음에만: 한 물음의 답이 다른 물음을 지우지 않고, 지난(이미 답한) 물음의 버튼, 모르는 물음, 물음 id 없는 답(둘 이상 기다림)은 거절한다", async () => {
      const { errandId, callRef } = await started([], [{ key: "birthDate", value: BIRTH }, { key: "reservationNumber", value: BOOKING }]);
      await calls.ingest([ask(callRef, "birthDate"), ev(callRef, { type: "ask_user", questionId: "q-booking", question: "예약번호 말씀해 주세요", shareKey: "reservationNumber" })]);
      await tick();
      expect(confirmCards().map((c) => c.primary?.action)).toEqual([{ do: "answer", optionId: "allow", questionId: "q-birth" }, { do: "answer", optionId: "allow", questionId: "q-booking" }]);
      await expect(refund.answerAsk(userId, errandId, "allow")).rejects.toMatchObject({ code: "VALIDATION" });
      await expect(refund.answerAsk(userId, errandId, "allow", "q-없음")).rejects.toMatchObject({ code: "VALIDATION" });
      bridge.requests.length = 0;
      await refund.answerAsk(userId, errandId, "allow", "q-birth");
      expect(JSON.parse(bridge.requests[0]?.body ?? "")).toEqual({ kind: "answer", questionId: "q-birth", allow: true, share: { birthDate: BIRTH } });
      // 지난 버튼(이미 답한 물음)을 또 눌러도 새 값이 나가지 않는다
      await expect(refund.answerAsk(userId, errandId, "allow", "q-birth")).rejects.toMatchObject({ code: "VALIDATION" });
      expect(bridge.requests).toHaveLength(1);
      // 남은 물음은 살아 있다
      await refund.answerAsk(userId, errandId, "deny", "q-booking");
      expect(JSON.parse(bridge.requests[1]?.body ?? "")).toEqual({ kind: "answer", questionId: "q-booking", allow: false });
    });

    it("값이 있는 정보를 물으면 카드와 푸시, 말해 줘: 물어본 그 정보 하나만 브리지에 넘긴다 (켜지 않은 다른 정보는 안 간다)", async () => {
      const { errandId, callRef } = await started(["reservationNumber"], [{ key: "reservationNumber", value: BOOKING }, { key: "birthDate", value: BIRTH }, { key: "name", value: "호재" }]);
      await calls.ingest([ask(callRef)]);
      await tick();
      const card = confirmCards().at(-1);
      expect(card).toMatchObject({ action: "none", say: "상담원이 생년월일을 물어용. 말해도 될까용?", lines: [{ label: "물어본 것", value: "생년월일" }], primary: { label: "말해 줘", action: { do: "answer", optionId: "allow" } }, secondary: { label: "말하지 마", action: { do: "answer", optionId: "deny" } } });
      expect(ConfirmCardSchema.safeParse(card).success).toBe(true);
      expect(card).not.toHaveProperty("expiresAtMs");
      expect(card?.consentToken).toBeUndefined();
      expect(JSON.stringify(card)).not.toContain(BIRTH);
      expect(pushes.find((p) => p.kind === "call_ask")).toMatchObject({ body: "상담원이 생년월일을 물어용. 말해도 될까용?" });
      bridge.requests.length = 0;
      await refund.answerAsk(userId, errandId, "allow");
      expect(bridge.requests).toHaveLength(1);
      expect(bridge.requests[0]).toMatchObject({ path: "/calls/" + callRef + "/inject", signatureOk: true });
      expect(JSON.parse(bridge.requests[0]?.body ?? "")).toEqual({ kind: "answer", questionId: "q-birth", allow: true, share: { birthDate: BIRTH } });
      expect(bridge.requests[0]?.body).not.toContain(BOOKING);
      // 한 번만 답한다
      await expect(refund.answerAsk(userId, errandId, "allow")).rejects.toMatchObject({ code: "VALIDATION" });
    });

    it("말하지 마: 값 없이 allow false만 간다", async () => {
      const { errandId, callRef } = await started([], [{ key: "birthDate", value: BIRTH }]);
      await calls.ingest([ask(callRef)]);
      bridge.requests.length = 0;
      await refund.answerAsk(userId, errandId, "deny");
      expect(JSON.parse(bridge.requests[0]?.body ?? "")).toEqual({ kind: "answer", questionId: "q-birth", allow: false });
      expect(bridge.requests[0]?.body).not.toContain(BIRTH);
    });

    it("60초가 지나면 답할 수 없다, 이상한 답과 남의 심부름은 거절, 브리지가 실패하면 물음이 되살아나 다시 답할 수 있다", async () => {
      const { errandId, callRef } = await started([], [{ key: "birthDate", value: BIRTH }]);
      await calls.ingest([ask(callRef)]);
      await expect(refund.answerAsk(userId, errandId, "maybe")).rejects.toMatchObject({ code: "VALIDATION" });
      bridge.status = 503;
      await expect(refund.answerAsk(userId, errandId, "allow")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
      bridge.status = 204;
      await refund.answerAsk(userId, errandId, "allow");
      await calls.ingest([ask(callRef)]);
      clock.now = NOON + 2 * 60_000;
      await expect(refund.answerAsk(userId, errandId, "allow")).rejects.toMatchObject({ code: "VALIDATION" });
    });

    it("사용자가 가진 값이 없는 정보(생년월일을 안 줬다)를 물으면 카드를 내지 않는다 (줄 수 있는 값이 없다)", async () => {
      const { callRef } = await started();
      await calls.ingest([ask(callRef)]);
      await tick();
      expect(confirmCards()).toHaveLength(0);
    });
  });

  describe("넘기기", () => {
    it("상담원이 본인을 찾음: 푸시와 넘기기 띠가 있는 카드, 내가 받을래 -> 브리지 handoff, 넘기는 중 -> 넘겼어요와 용이 말, 심부름은 done", async () => {
      const { errandId, callRef } = await started();
      await calls.ingest([ev(callRef, { type: "status", status: "with_agent" }), ev(callRef, { type: "handoff_requested", reason: "본인 통화 요구" })]);
      await tick();
      expect(pushes.some((p) => p.kind === "call_handoff")).toBe(true);
      expect(lives().at(-1)).toMatchObject({ state: "calling", handoff: { button: { label: "내가 받을래" } } });
      bridge.requests.length = 0;
      expect(await calls.handoff(userId, callRef)).toEqual({ status: "handoff" });
      expect(bridge.requests[0]).toMatchObject({ path: "/calls/" + callRef + "/handoff", signatureOk: true });
      await calls.ingest([ev(callRef, { type: "status", status: "handoff" })]);
      await tick();
      expect(lives().at(-1)).toMatchObject({ state: "handoff", title: "내 폰으로 넘기는 중", sub: "항공사 고객센터" });
      expect(lives().at(-1)?.handoff).toBeUndefined();
      await calls.ingest([ev(callRef, { type: "ended", reason: "handed_off", durationSec: 200 })]);
      await tick();
      expect(lives().at(-1)).toMatchObject({ state: "done", title: "내 폰으로 넘겼어요", sub: "상담원과 직접 통화 중" });
      expect(published.find((e) => e.type === "say")).toMatchObject({ text: "통화 끝나면 알려 주세용. 접수번호 받아 둘게용." });
      expect(await errands.get(userId, errandId)).toMatchObject({ status: "done" });
    });

    it("넘기기 번호가 없으면 진행 카드에 넘기기 띠가 없고 푸시도 없다", async () => {
      const { errandId, token } = await draft(undefined, false);
      const res = await calls.confirmAndStart(userId, errandId, { consentToken: token, shared: [] });
      if (res.next !== "call_started") throw new Error("걸리지 않았다");
      published.length = 0;
      await calls.ingest([ev(res.callRef, { type: "status", status: "with_agent" }), ev(res.callRef, { type: "handoff_requested", reason: "본인 통화 요구" })]);
      await tick();
      expect(lives().at(-1)?.handoff).toBeUndefined();
      expect(pushes.some((p) => p.kind === "call_handoff")).toBe(false);
    });

    it("넘기기 전화를 안 받음(handoff_no_answer): 심부름 failed, 용이 말", async () => {
      const { errandId, callRef } = await started();
      await calls.ingest([ev(callRef, { type: "ended", reason: "handoff_no_answer", durationSec: 60 })]);
      await tick();
      expect(await errands.get(userId, errandId)).toMatchObject({ status: "failed" });
      expect(published.find((e) => e.type === "say")).toMatchObject({ text: "전화를 안 받으셔서 끊었어용" });
    });
  });

  describe("끝: 접수 결과, 대기 상한, 환불 확인", () => {
    const answers = (callRef: string, over: Record<string, string> = {}): CallEvent[] =>
      Object.entries({ ticket: "RF-20261205-77", amount: "120,000원", refund_to: "결제한 카드", when: "2026-12-10", ...over }).map(([questionId, answer]) => ev(callRef, { type: "answer", questionId, answer }));

    it("접수번호를 받고 끝: 환불 기다림(refund_pending), 요약 카드는 받아 적은 답만, 약속한 날 + 1일에 확인 작업, 말해도 되는 정보 값은 지워진다", async () => {
      const { errandId, callRef } = await started();
      await calls.ingest([...answers(callRef), ev(callRef, { type: "ended", reason: "completed", durationSec: 600 })]);
      await tick();
      expect(await errands.get(userId, errandId)).toMatchObject({ status: "waiting_external", substep: "refund_pending" });
      expect(lives().at(-1)).toMatchObject({ state: "done", title: "고객센터 통화 끝", sub: "10분" });
      const card = confirmCards().at(-1);
      expect(card).toMatchObject({
        action: "none",
        say: "통화 끝났어용! 환불 접수돼 있대용.",
        lines: [{ label: "접수번호", value: "RF-20261205-77" }, { label: "환불 금액", value: "120,000원" }, { label: "돌아오는 곳", value: "결제한 카드" }, { label: "언제", value: "2026-12-10" }],
        notes: [{ icon: "bell", text: "돈 들어오면 알려 드릴게용" }],
        primary: { label: "고마워", action: { do: "send", text: "고마워" } },
        secondary: { label: "통화 내용 보기", action: { do: "open", to: "errands/[id]", id: errandId } },
        order: "secondary-first",
      });
      expect(card?.consentToken).toBeUndefined();
      expect(pushes.find((p) => p.kind === "call_ended")).toMatchObject({ body: "고객센터 통화 끝" });
      // 12월 10일 + 1일 = 12월 11일 09:00 KST
      expect(enqueue).toHaveBeenCalledWith(JOB_REFUND_CHECK, errandId + ":0", { errandId }, new Date(Date.UTC(2026, 11, 11, 0, 0, 0)));
      const stored = JSON.stringify((await t.pool.query("select quote_json from errands where id = $1", [errandId])).rows);
      expect(stored).not.toContain('"enc"');
      expect(stored).not.toContain("\"share\"");
    });

    it("환불 들어왔어용? 확인: 카드와 푸시(금액, 약속한 날은 통화에서 받은 값), 들어왔어 -> done, 아직이야 -> 하루 뒤 다시 (최대 세 번)", async () => {
      const { errandId, callRef } = await started();
      await calls.ingest([...answers(callRef), ev(callRef, { type: "ended", reason: "completed", durationSec: 60 })]);
      published.length = 0;
      await refund.refundCheck(errandId);
      await tick();
      expect(confirmCards().at(-1)).toMatchObject({
        say: "항공사 고객센터 환불 들어왔어용?",
        lines: [{ label: "환불 금액", value: "120,000원" }, { label: "약속한 날", value: "12월 10일" }],
        primary: { label: "들어왔어", action: { do: "answer", optionId: "received" } },
        secondary: { label: "아직이야", action: { do: "answer", optionId: "not_yet" } },
      });
      expect(pushes.find((p) => p.kind === "refund_check")).toBeDefined();
      enqueue.mockClear();
      await refund.answerRefundCheck(userId, errandId, "not_yet");
      expect(enqueue).toHaveBeenCalledWith(JOB_REFUND_CHECK, errandId + ":1", { errandId }, new Date(NOON + 24 * 3600_000));
      await refund.answerRefundCheck(userId, errandId, "not_yet");
      enqueue.mockClear();
      await refund.answerRefundCheck(userId, errandId, "not_yet");
      expect(enqueue).not.toHaveBeenCalled();
      await refund.answerRefundCheck(userId, errandId, "received");
      expect(await errands.get(userId, errandId)).toMatchObject({ status: "done" });
      // 끝난 뒤의 확인 작업은 아무것도 안 한다
      published.length = 0;
      await refund.refundCheck(errandId);
      await tick();
      expect(published).toHaveLength(0);
      await expect(refund.answerRefundCheck(userId, errandId, "received")).rejects.toMatchObject({ code: "VALIDATION" });
    });

    it("약속한 날을 못 받으면 날짜를 지어내지 않는다: 카드에 약속한 날 줄이 없고, 통화 끝 + 7일에 확인한다", async () => {
      const { errandId, callRef } = await started();
      await calls.ingest([...answers(callRef, { when: "카드사 처리 뒤" }), ev(callRef, { type: "ended", reason: "completed", durationSec: 60 })]);
      expect(enqueue).toHaveBeenCalledWith(JOB_REFUND_CHECK, errandId + ":0", { errandId }, new Date(NOON + 5000 + 7 * 24 * 3600_000));
      published.length = 0;
      await refund.refundCheck(errandId);
      await tick();
      expect(confirmCards().at(-1)?.lines).toEqual([{ label: "환불 금액", value: "120,000원" }]);
    });

    it("접수번호를 못 받고 끝: 환불을 기다리지 않고 done, 말은 접수번호는 못 받았어용, 확인 작업 없음", async () => {
      const { errandId, callRef } = await started();
      await calls.ingest([ev(callRef, { type: "answer", questionId: "amount", answer: "모름" }), ev(callRef, { type: "ended", reason: "completed", durationSec: 80 })]);
      await tick();
      expect(await errands.get(userId, errandId)).toMatchObject({ status: "done" });
      expect(confirmCards().at(-1)).toMatchObject({ say: "접수번호는 못 받았어용.", notes: [] });
      expect(enqueue).not.toHaveBeenCalled();
    });

    it("대기 상한: 심부름 failed, 통화 끝 카드와 시간 초과 카드(설정의 대기 상한 분, 메뉴까지 갔으면 그 줄), 다시 걸어 줘는 새 카드를 부르는 글", async () => {
      const { errandId, callRef } = await started();
      await calls.ingest([ev(callRef, { type: "dtmf", digits: "1" }), ev(callRef, { type: "ended", reason: "hold_timeout", durationSec: CALL_LIMITS.support.maxHoldSec + 5 })]);
      await tick();
      expect(await errands.get(userId, errandId)).toMatchObject({ status: "failed", errorCode: "CALL_HOLD_TIMEOUT" });
      expect(lives().at(-1)).toMatchObject({ state: "done", title: "고객센터 통화 끝" });
      expect(published.find((e) => e.type === "blocked")).toMatchObject({
        code: "CALL_HOLD_TIMEOUT",
        card: { action: "none", say: "40분 기다려도 상담원이 안 받았어용.", lines: [{ label: "기다린 시간", value: "40분" }, { label: "자동응답", value: "환불 메뉴까지 갔어요" }], primary: { label: "다시 걸어 줘", action: { do: "send", text: "다시 걸어 줘" } }, secondary: { label: "그만할래" } },
      });
    });

    it("자동응답을 못 넘김: failed와 안내 카드 (자동 재발신 없음)", async () => {
      const { errandId, callRef } = await started();
      await calls.ingest([ev(callRef, { type: "ended", reason: "ivr_stuck", durationSec: 120 })]);
      await tick();
      expect(await errands.get(userId, errandId)).toMatchObject({ status: "failed", errorCode: "CALL_IVR_STUCK" });
      expect(published.find((e) => e.type === "blocked")).toMatchObject({ code: "CALL_IVR_STUCK", card: { say: "자동응답에서 길을 못 찾았어용." } });
      expect(bridge.requests.filter((r) => r.path === "/calls")).toHaveLength(1);
    });
  });

  describe("동의한 정보: 자막에서 가림, 끝나면 지움", () => {
    beforeEach(async () => {
      await t.pool.query("delete from consents where user_id = $1", [userId]);
      await t.pool.query("delete from errand_events where errand_id in (select id from errands where user_id = $1)", [userId]);
      await t.pool.query("delete from errands where user_id = $1", [userId]);
    });
    const shareLeft = async (errandId: string): Promise<boolean> => JSON.stringify((await t.pool.query("select quote_json from errands where id = $1", [errandId])).rows).includes('"enc"');

    it("자막과 받아 적은 답에서 동의한 값(예약번호)은 끝 4자리만 남기고 가린다 (공백, 하이픈이 끼어도). 이름은 가리지 않는다. 저장된 글에도 카드에도 원문이 없다", async () => {
      const { callRef } = await started(["reservationNumber", "name"]);
      await calls.ingest([
        ev(callRef, { type: "status", status: "with_agent" }),
        ev(callRef, { type: "line", side: "yongi", text: "호재님 예약번호는 AB 12-CD입니다" }),
        ev(callRef, { type: "answer", questionId: "ticket", answer: "접수 AB12CD 건" }),
      ]);
      await tick();
      const stored = JSON.stringify((await t.pool.query("select text from call_lines where call_id = $1", [callRef])).rows) + JSON.stringify((await t.pool.query("select summary_json from calls where id = $1", [callRef])).rows);
      expect(stored).not.toContain("AB12");
      expect(stored).not.toContain("AB 12");
      expect(stored).toContain("호재님 예약번호는 **12CD입니다");
      expect(stored).toContain("접수 **12CD 건");
      expect(JSON.stringify(lives())).not.toContain("AB 12-CD");
      expect(JSON.stringify(lives())).toContain("**12CD");
    });

    it("maskShared: 4자 이하는 통째로, 값이 없으면 그대로, 정규식 글자가 든 값도 안전", () => {
      expect(maskShared("번호 1234 입니다", ["1234"])).toBe("번호 **** 입니다");
      expect(maskShared("그냥 말", [])).toBe("그냥 말");
      expect(maskShared("a.b+c(d)e 맞아", ["a.b+c(d)e"])).toBe("****(d)e 맞아");
    });

    it("maskShared: 말로 읽힌 같은 값도 가린다: 1990.01.02, 1990년 1월 2일, 일구구공 공일 공이, 에이비 일이삼사 (끝 4자리만 남는다)", () => {
      expect(maskShared("생일은 1990.01.02예요", ["1990-01-02"])).toBe("생일은 ****0102예요");
      expect(maskShared("생일은 1990년 1월 2일이에요", ["1990-01-02"])).toBe("생일은 **0102일이에요");
      expect(maskShared("생일은 1990년 01월 02일이에요", ["1990-01-02"])).toBe("생일은 ****0102일이에요");
      expect(maskShared("일구구공 공일 공이입니다", ["1990-01-02"])).toBe("****0102입니다");
      expect(maskShared("에이비 일이삼사입니다", ["AB1234"])).toBe("**1234입니다");
      expect(maskShared("AB 1234와 에이비 일이삼사 둘 다", ["AB1234"])).toBe("**1234와 **1234 둘 다");
      // 다른 값은 건드리지 않는다
      expect(maskShared("1990년 3월 4일이요", ["1990-01-02"])).toBe("1990년 3월 4일이요");
      expect(maskShared("오늘은 날씨가 좋아요", ["AB1234"])).toBe("오늘은 날씨가 좋아요");
    });

    it("지우는 길: 그만둠(declined), 미뤄 둔 전화 거절, 막힘, 끝남이면 값이 지워진다", async () => {
      // 그만둠
      const a = await draft();
      await errands.applyEvent(a.errandId, { type: "declined", source: "user" });
      expect(await shareLeft(a.errandId)).toBe(true);
      await calls.onErrandChanged({ errandId: a.errandId, userId, from: "awaiting_confirm", to: "cancelled", eventType: "declined", substep: null });
      expect(await shareLeft(a.errandId)).toBe(false);
      // 막힘 (번호 목록 밖)
      const b = await draft();
      await calls.patchNumber(csNumberId, { active: false });
      expect(await calls.confirmAndStart(userId, b.errandId, { consentToken: b.token, shared: [] })).toMatchObject({ next: "blocked", code: "CALL_NUMBER_NOT_ALLOWED" });
      expect(await shareLeft(b.errandId)).toBe(false);
      await calls.patchNumber(csNumberId, { active: true });
      // 끝남
      const { errandId, callRef } = await started(["name"]);
      expect(await shareLeft(errandId)).toBe(true);
      await calls.ingest([ev(callRef, { type: "ended", reason: "completed", durationSec: 20 })]);
      expect(await shareLeft(errandId)).toBe(false);
    });

    it("미뤄 둔 전화를 거절하면(cancelScheduled) 값이 지워진다", async () => {
      clock.now = Date.UTC(2026, 11, 5, 13, 0, 0); // 22:00 KST
      const { errandId, token } = await draft();
      const blocked = await calls.confirmAndStart(userId, errandId, { consentToken: token, shared: [] });
      if (blocked.next !== "blocked") throw new Error("막히지 않았다");
      await calls.confirmAndStart(userId, errandId, { consentToken: blocked.card.consentToken ?? "", shared: ["reservationNumber"] });
      expect(await shareLeft(errandId)).toBe(true);
      await calls.cancelScheduled(userId, errandId);
      await calls.onErrandChanged({ errandId, userId, from: "waiting_external", to: "cancelled", eventType: "cancel_requested", substep: null });
      expect(await shareLeft(errandId)).toBe(false);
    });

    it("점검 작업: 안 눌린 확인 카드, 끝난 심부름, 끝났다는 사건이 안 온 통화(1시간 넘게)의 값을 지운다. 통화는 error로 닫고 심부름은 failed", async () => {
      const stale = await draft();
      const finished = await draft();
      await errands.applyEvent(finished.errandId, { type: "declined", source: "user" });
      const live = await started(["name"]);
      // DB의 수정 시각은 진짜 시계라 시험의 가짜 시계에 맞춰 둔다
      await t.pool.query("update errands set updated_at = $2 where user_id = $1", [userId, new Date(NOON)]);
      expect(await calls.sweepShare()).toBe(1); // 방금 만든 카드와 진행 중인 통화는 그대로, 끝난 것만
      expect(await shareLeft(finished.errandId)).toBe(false);
      expect(await shareLeft(stale.errandId)).toBe(true);
      expect(await shareLeft(live.errandId)).toBe(true);
      clock.now = NOON + 2 * 3600_000;
      expect(await calls.sweepShare()).toBe(2);
      expect(await shareLeft(stale.errandId)).toBe(false);
      expect(await shareLeft(live.errandId)).toBe(false);
      expect((await t.pool.query("select status, end_reason from calls where id = $1", [live.callRef])).rows).toEqual([{ status: "ended", end_reason: "error" }]);
      expect(await errands.get(userId, live.errandId)).toMatchObject({ status: "failed" });
    });

    it("지우기가 실패하면 운영 알림을 남기고 삼키지 않는다: 점검은 계속 돌고 다음 점검이 다시 지운다", async () => {
      const d = await draft();
      // DB의 updated_at은 실제 now()라 가짜 시계(NOON)에 맞춘다 (실제 날짜가 NOON을 지나도 같은 결과)
      await t.pool.query("update errands set updated_at = $2 where id = $1", [d.errandId, new Date(NOON)]);
      clock.now = NOON + 2 * 3600_000;
      const log = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
      const fail = vi.spyOn(errands, "replaceQuote").mockRejectedValueOnce(new Error("db down"));
      try {
        expect(await calls.sweepShare()).toBe(0);
        expect(log).toHaveBeenCalledWith(expect.stringContaining("운영 알림: 동의한 정보 값을 지우지 못했다"));
        expect(await shareLeft(d.errandId)).toBe(true);
        expect(await calls.sweepShare()).toBe(1);
        expect(await shareLeft(d.errandId)).toBe(false);
      } finally {
        fail.mockRestore();
        log.mockRestore();
      }
    });

    it("계정을 지우면(심부름 행이 지워지면) 값도 같이 사라진다", async () => {
      const d = await draft();
      await t.pool.query("delete from consents where errand_id = $1", [d.errandId]);
      await t.pool.query("delete from errand_events where errand_id = $1", [d.errandId]);
      await t.pool.query("delete from errands where id = $1", [d.errandId]);
      expect(await shareLeft(d.errandId)).toBe(false);
    });

    it("걸었어용 말풍선(RefundWait 보드)이 진행 카드 앞에 한 번 간다", async () => {
      const { errandId, token } = await draft();
      published.length = 0;
      await calls.confirmAndStart(userId, errandId, { consentToken: token, shared: [] });
      await tick();
      expect(published.filter((e) => e.type === "say")).toEqual([{ type: "say", messageId: expect.any(String), text: "걸었어용. 기다리는 동안 다른 거 하셔도 돼용.", errandId }]);
    });

    it("카드에 없는 항목을 보내면 확인 토큰을 쓰기 전에 거절한다 (같은 토큰으로 바르게 다시 보낼 수 있다). 토큰이 묶는 것은 카드에 보인 칸 전체이고 켠 부분집합이 아니다", async () => {
      const { errandId, token } = await draft();
      await expect(calls.confirmAndStart(userId, errandId, { consentToken: token, shared: ["birthDate"] })).rejects.toMatchObject({ code: "VALIDATION" });
      expect((await calls.confirmAndStart(userId, errandId, { consentToken: token, shared: ["reservationNumber"] })).next).toBe("call_started");
    });
  });

  it("parsePromisedDate: 2026-12-10, 12월 3일은 읽고 모르는 글은 undefined (지어내지 않는다)", () => {
    expect(parsePromisedDate("2026-12-10까지", NOON)).toBe(Date.UTC(2026, 11, 9, 15, 0, 0));
    expect(parsePromisedDate("12월 9일쯤", NOON)).toBe(Date.UTC(2026, 11, 8, 15, 0, 0));
    // 이미 지난 날짜는 다음 해의 그 날, 없는 날짜는 버린다
    expect(parsePromisedDate("1월 3일", Date.UTC(2026, 11, 28, 3, 0, 0))).toBe(Date.UTC(2027, 0, 2, 15, 0, 0));
    expect(parsePromisedDate("2월 30일", NOON)).toBeUndefined();
    expect(parsePromisedDate("2026-02-31", NOON)).toBeUndefined();
    expect(parsePromisedDate("카드사 처리 뒤", NOON)).toBeUndefined();
    expect(parsePromisedDate("13월 40일", NOON)).toBeUndefined();
  });
});
