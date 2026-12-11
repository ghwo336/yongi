import { ConfirmCardSchema, ErrandViewSchema } from "@yongi/shared";
import type { ErrandKind, ErrandStatus } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testConfig } from "../../../test/config";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertErrand, insertUser } from "../../../test/fixtures";
import { JobsService } from "../jobs/jobs.service";
import { ConsentRepository } from "../consent/consent.repository";
import { ConsentService } from "../consent/consent.service";
import type { UsersService } from "../users/users.service";
import { CardsService } from "./cards.service";
import type { ErrandRecord } from "./errand-record";
import type { MarketErrandFacts } from "./market-view";

const WON = 10n ** 18n;
const HASH = "0x" + "ab".repeat(32);
const quote = (over: Record<string, unknown> = {}) => ({
  title: "점심, 김밥 외 1개",
  sub: "주문 서비스, 오후 12:10",
  serviceName: "주문 서비스",
  amountAokrw: (9_500n * WON).toString(),
  quoteHash: HASH,
  lines: [
    { label: "김밥 2줄", qty: 2, unitAokrw: (3_500n * WON).toString(), amountAokrw: (7_000n * WON).toString() },
    { label: "어묵", qty: 1, unitAokrw: (2_500n * WON).toString(), amountAokrw: (2_500n * WON).toString() },
  ],
  ...over,
});

describe("CardsService (실제 Postgres, 확인 토큰은 consent 모듈)", () => {
  let t: TestDb;
  let svc: CardsService;
  let consent: ConsentService;
  let userId: string;
  const clock = { now: 1_800_000_000_000, nowMs() { return this.now; } };

  beforeAll(async () => {
    t = await createTestDb();
    const jobs = new JobsService(testConfig({ databaseUrl: t.url }));
    consent = new ConsentService(new ConsentRepository(t.db), testConfig(), clock, jobs);
    svc = new CardsService(consent, {} as UsersService, clock);
    userId = await insertUser(t.db);
  });
  afterAll(async () => {
    await t.drop();
  });

  async function errand(over: Partial<ErrandRecord> = {}, rowOver: { status?: ErrandStatus; kind?: ErrandKind } = {}): Promise<ErrandRecord> {
    const id = await insertErrand(t.db, userId, { serviceId: "order-mock", ...rowOver });
    return {
      id,
      userId,
      kind: rowOver.kind ?? "order",
      status: rowOver.status ?? "awaiting_confirm",
      substep: null,
      serviceId: "order-mock",
      amountAokrw: 9_500n * WON,
      quote: quote(),
      errorCode: null,
      createdAtMs: clock.now,
      ...over,
    };
  }

  describe("confirm(pay)", () => {
    it("카드 스냅숏: 말, 줄(합계 위에 구분선), 버튼, 만료, 토큰 (스키마 통과)", async () => {
      const e = await errand();
      const card = await svc.confirm(e, "pay");
      expect(ConfirmCardSchema.safeParse(card).success).toBe(true);
      const { consentToken, expiresAtMs, ...rest } = card;
      expect(consentToken?.length).toBeGreaterThan(30);
      expect(expiresAtMs).toBe(clock.now + 300_000);
      expect(rest).toEqual({
        errandId: e.id,
        action: "pay",
        variant: "pay",
        say: "9,500원이에용. 이대로 다녀올까용?",
        lines: [
          { label: "김밥 2줄", value: "7,000원" },
          { label: "어묵", value: "2,500원" },
          { label: "합계", value: "9,500원", tone: "strong", divider: true },
        ],
        notes: [],
        primary: { label: "다녀와", action: { do: "confirm" } },
        secondary: { label: "바꿀래", action: { do: "focus" } },
      });
    });

    it("방패 문장은 한도 안임을 확인한 호출만 붙인다 (chain: true)", async () => {
      const card = await svc.confirm(await errand(), "pay", { withinPermission: true });
      expect(card.notes).toEqual([{ icon: "shield", text: "주문 서비스 권한 안이에요", chain: true }]);
    });

    it("토큰은 같은 심부름, 같은 사용자, 지금 계산한 payloadHash로만 쓸 수 있다", async () => {
      const e = await errand();
      const card = await svc.confirm(e, "pay");
      const hash = svc.payloadHash(e, "pay");
      await expect(consent.consume(card.consentToken ?? "", { userId, errandId: e.id, payloadHash: hash, action: "pay" })).resolves.toBeDefined();
    });

    it("카드 내용(금액, 줄, 제목, 서비스)이 바뀌면 해시가 달라져 옛 토큰은 쓸 수 없다", async () => {
      const e = await errand();
      const card = await svc.confirm(e, "pay");
      const changed = { ...e, quote: quote({ amountAokrw: (9_600n * WON).toString() }) };
      expect(svc.payloadHash(changed, "pay")).not.toBe(svc.payloadHash(e, "pay"));
      await expect(consent.consume(card.consentToken ?? "", { userId, errandId: e.id, payloadHash: svc.payloadHash(changed, "pay") })).rejects.toMatchObject({ code: "CONSENT_INVALID" });
    });

    it("payloadHash는 결정적이다 (같은 입력은 같은 해시, 행동이 다르면 다르다)", async () => {
      const e = await errand();
      expect(svc.payloadHash(e, "pay")).toBe(svc.payloadHash({ ...e }, "pay"));
      expect(svc.payloadHash(e, "pay")).toMatch(/^[0-9a-f]{64}$/);
      expect(svc.payloadHash(e, "pay")).not.toBe(svc.payloadHash(e, "cancel"));
      const otherTitle = { ...e, quote: quote({ title: "다른 제목" }) };
      expect(svc.payloadHash(otherTitle, "pay")).not.toBe(svc.payloadHash(e, "pay"));
      const otherService = { ...e, serviceId: "reservation-mock" };
      expect(svc.payloadHash(otherService, "pay")).not.toBe(svc.payloadHash(e, "pay"));
    });

    it("견적이 없거나 모양이 틀리면 카드를 만들지 않는다 (INTERNAL)", async () => {
      await expect(svc.confirm(await errand({ quote: null }), "pay")).rejects.toMatchObject({ code: "INTERNAL" });
      await expect(svc.confirm(await errand({ quote: { title: "x" } }), "pay")).rejects.toMatchObject({ code: "INTERNAL" });
    });
  });

  describe("confirm(cancel)", () => {
    it("취소 카드 스냅숏: 돌려받는 돈, 내 지갑, 바로, 환불 방패 (취소 만료 5분)", async () => {
      const e = await errand({ kind: "reservation" }, { kind: "reservation", status: "waiting_external" });
      const card = await svc.confirm(e, "cancel");
      expect(ConfirmCardSchema.safeParse(card).success).toBe(true);
      expect(card).toMatchObject({
        action: "cancel",
        title: "예약을 취소할까요?",
        say: "정말 취소할까용?",
        lines: [
          { label: "돌려받는 돈", value: "9,500원", tone: "strong" },
          { label: "돌아오는 곳", value: "내 지갑" },
          { label: "언제", value: "취소하면 바로" },
        ],
        notes: [{ icon: "shield", text: "환불은 내 지갑으로만 와요. 마루 체인이 확인해요.", chain: true }],
        primary: { label: "취소하기", action: { do: "cancel" } },
        secondary: { label: "그대로 둘래", action: { do: "dismiss" } },
        expiresAtMs: clock.now + 300_000,
      });
      // 2026-11-30 Cancel 보드가 정본이다 (DR-82): 옛 글을 쓰지 않는다
      expect(JSON.stringify(card)).not.toMatch(/취소하면 돈이 돌아와요|받는 곳|안 할래요/);
      const order = await svc.confirm(await errand(), "cancel");
      expect(order.title).toBe("주문을 취소할까요?");
    });
  });

  describe("view", () => {
    it("끝난 심부름: 다녀옴, 금액 글, 오늘 묶음, 아이콘은 종류로 (스키마 통과)", async () => {
      const v = svc.view(await errand({}, { status: "done" }));
      expect(ErrandViewSchema.safeParse(v).success).toBe(true);
      expect(v).toMatchObject({
        kind: "order",
        status: "done",
        icon: "order",
        title: "점심, 김밥 외 1개",
        sub: "주문 서비스, 오후 12:10",
        amount: "9,500원",
        statusTag: { label: "다녀옴", tone: "muted" },
        struck: false,
        dayLabel: "오늘",
      });
      expect(v.live).toBeUndefined();
      expect(v.detail).toBeUndefined();
    });

    it("못 간 심부름은 줄이 그어지고 danger, 취소는 줄이 그어지고 muted", async () => {
      const failed = svc.view(await errand({ status: "failed" }));
      expect(failed).toMatchObject({ struck: true, statusTag: { label: "못 감", tone: "danger" } });
      expect(svc.view(await errand({ status: "cancelled" }))).toMatchObject({ struck: true, statusTag: { tone: "muted" } });
    });

    it("하는 중이면 live가 있다, 금액이 아직 없으면 amount가 없다", async () => {
      const running = svc.view(await errand({ status: "running", amountAokrw: null }));
      expect(running.live).toEqual({ startedAtMs: clock.now, note: "가는 중이에요" });
      expect(running.amount).toBeUndefined();
    });

    it("내역 행 글 (Errands, Detail 보드): 하는 중 예약, 구독 회차, 한 번에 쓸 돈 넘음, 주문 시각, 취소 조건", async () => {
      const startAtMs = Date.UTC(2026, 11, 4, 10, 0);
      const reserved = quote({ sub: "예약 서비스", serviceName: "예약 서비스", title: "강남 화로 예약", quoteParams: { startAtMs, partySize: 4 }, refundDeadlineMs: startAtMs - 86_400_000 });
      const running = svc.view(await errand({ quote: reserved, kind: "reservation", status: "waiting_external", amountAokrw: 20_000n * WON }, { kind: "reservation", status: "waiting_external" }), { detail: true });
      expect(running).toMatchObject({ sub: "보증금 20,000원 들고 가는 중", live: { note: "도착해서 기다리고 있어요" } });
      expect(running.detail).toMatchObject({ subtitle: "12월 4일(금) 오후 7:00, 4명", condition: "12월 3일까지 취소하면 전부 내 지갑으로 돌아와요." });
      const round = { subscriptionId: "s", round: 1, atMs: startAtMs, nextAtMs: null, label: "커피", productName: "아메리카노" };
      expect(svc.view(await errand({ quote: quote({ sub: "구독 서비스", subscription: round }), kind: "subscription_charge", status: "done" }, { kind: "subscription_charge", status: "done" })).sub).toBe("정기 결제, 1주차");
      expect(svc.view(await errand({ quote: quote({ sub: "주문 서비스" }), status: "blocked", errorCode: "CHAIN_PER_TX_LIMIT" }, { status: "blocked" })).sub).toBe("한 번에 쓸 돈을 넘었어요");
      expect(svc.view(await errand({ quote: quote({ sub: "주문 서비스" }), status: "done" }, { status: "done" })).sub).toMatch(/^주문 서비스, 오[전후] \d+:\d{2}$/);
    });

    it("모든 줄에 종류 글(kindLabel), 진행 카드(live)는 짧은 심부름에만 (DR-110)", async () => {
      expect(svc.view(await errand({}, { status: "done" })).kindLabel).toBe("주문");
      const sub = svc.view(await errand({ kind: "subscription_charge", status: "running" }, { kind: "subscription_charge", status: "running" }));
      expect(sub).toMatchObject({ kindLabel: "구독" });
      expect(sub.live).toBeUndefined();
      expect(svc.view(await errand({ kind: "call_refund", status: "running" }, { kind: "call_refund", status: "running" })).kindLabel).toBe("환불 전화");
    });

    describe("중고 줄 (DR-110, 2026-12-11b)", () => {
      const base: MarketErrandFacts = { side: "seller", title: "에어팟 프로 2세대", stage: "searching", needsYou: false, priceAokrw: 95_000n * WON, openedAtMs: clock.now - 86_400_000, changedAtMs: clock.now, withdrawable: true, locked: false, listingId: "l1" };
      const sell = async (): Promise<ErrandRecord> => errand({ kind: "sell", status: "waiting_external", quote: null, amountAokrw: null }, { kind: "sell", status: "waiting_external" });
      const buy = async (): Promise<ErrandRecord> => errand({ kind: "buy", status: "waiting_external", quote: null, amountAokrw: null }, { kind: "buy", status: "waiting_external" });

      it("단계마다 제목은 물건 이름, 부제와 꼬리표는 표대로. 심부름, 도착해서 기다리고 있어요가 없고 타이머도 없다", async () => {
        const e = await sell();
        const cases: [Partial<MarketErrandFacts>, string, { label: string; shape?: string }][] = [
          [{ stage: "searching" }, "사려는 사람 찾는 중 · 2일째", { label: "찾는 중", shape: "dot" }],
          [{ stage: "haggling", peerName: "별용이", theirOfferAokrw: 80_000n * WON }, "별용이와 흥정 중 · 상대 80,000원", { label: "흥정 중", shape: "dot" }],
          [{ stage: "agreed", needsYou: true, peerName: "별용이", priceAokrw: 88_000n * WON }, "별용이와 88,000원에 맞췄어요", { label: "내 확인 필요", shape: "pill" }],
          [{ stage: "agreed", needsYou: false, peerName: "별용이", priceAokrw: 88_000n * WON }, "별용이와 88,000원에 맞췄어요", { label: "거래 중" }],
          [{ stage: "handed" }, "건넸어요 · 3일 뒤 들어와요", { label: "거래 중" }],
          [{ stage: "checking" }, "확인 중이에요", { label: "확인 중" }],
          [{ stage: "done", priceAokrw: 88_000n * WON }, "팔았어요 · 88,000원", { label: "다녀옴" }],
          [{ stage: "withdrawn", withdrawable: false }, "그만둠", { label: "내렸어요" }],
        ];
        for (const [over, sub, tag] of cases) {
          const v = svc.view(e, { market: { ...base, ...over } });
          expect(ErrandViewSchema.safeParse(v).success).toBe(true);
          expect(v).toMatchObject({ title: "에어팟 프로 2세대", sub, statusTag: tag, kindLabel: "중고 팔기", struck: false, icon: "tag" });
          expect(v.live).toBeUndefined();
          expect(JSON.stringify(v)).not.toMatch(/심부름|도착해서 기다리고 있어요/);
        }
      });

      it("가격은 오른쪽 위: 공개 가격, 내 구하기는 N만 원까지 (내 화면에만). 사진 없는 구하기는 search 아이콘", async () => {
        const v = svc.view(await buy(), { market: { ...base, side: "buyer", title: "에어팟 프로", priceAokrw: 300_000n * WON, ceiling: true, listingId: undefined, wantId: "w1" } });
        expect(v).toMatchObject({ kindLabel: "중고 구하기", icon: "search", amount: "30만 원까지", sub: "파는 사람 찾는 중 · 2일째" });
        expect(v.thumb).toBeUndefined();
        expect(svc.view(await sell(), { market: base }).amount).toBe("95,000원");
      });

      it("흥정 중이면 이야기 id, 열린 매물은 내리기 시트 글, 성사 제안 뒤면 잠김 (DR-112)", async () => {
        const haggling = svc.view(await sell(), { market: { ...base, stage: "haggling", peerName: "별용이", threadId: "t1" }, detail: true });
        expect(haggling.market).toMatchObject({ side: "seller", stage: "haggling", threadId: "t1", withdraw: { listingId: "l1", title: "에어팟 프로 2세대를 내릴까요?", body: "사려는 사람 찾기를 멈춰요. 돈은 움직이지 않아요. 별용이와 하던 흥정도 접혀요." } });
        expect(haggling.detail?.lines).toEqual([{ label: "보여 줄 가격", value: "95,000원", tone: "strong" }, { label: "상태", value: "별용이와 흥정 중" }]);
        const want = svc.view(await buy(), { market: { ...base, side: "buyer", title: "에어팟 프로", listingId: undefined, wantId: "w1" } });
        expect(want.market?.withdraw).toEqual({ wantId: "w1", title: "에어팟 프로 구하기를 그만둘까요?", body: "파는 사람 찾기를 멈춰요. 돈은 움직이지 않아요." });
        const locked = svc.view(await sell(), { market: { ...base, stage: "funded", withdrawable: false, locked: true } });
        expect(locked.market).toMatchObject({ withdrawLocked: true });
        expect(locked.market?.withdraw).toBeUndefined();
        expect(locked.market?.threadId).toBeUndefined();
      });

      it("서버가 닫은 환불 줄: 닫힌 줄 꼬리표, 부제 환불됐어요, 환불된 심부름은 환불됨 보조 꼬리표", async () => {
        const e = { ...(await buy()), status: "cancelled" as const, refunded: true };
        const v = svc.view(e, { market: { ...base, side: "buyer", stage: "closed", refunded: true, withdrawable: false, listingId: undefined, wantId: "w1" } });
        expect(ErrandViewSchema.safeParse(v).success).toBe(true);
        expect(v).toMatchObject({ sub: "환불됐어요", statusTag: { label: "취소됨" }, amountTag: { label: "환불됨" } });
        expect(JSON.stringify(v)).not.toContain("내렸어요");
        expect(svc.view(await sell(), { market: base }).amountTag).toBeUndefined();
      });
    });

    it("견적이 없으면 제목은 심부름, 상세는 줄을 견적에서 만든다 (detail은 요청할 때만)", async () => {
      expect(svc.view(await errand({ quote: null })).title).toBe("심부름");
      const detail = svc.view(await errand(), { detail: true }).detail;
      expect(detail?.lines).toEqual([
        { label: "김밥 2줄", value: "7,000원" },
        { label: "어묵", value: "2,500원" },
      ]);
    });

    it("제목: 예약은 '강남 화로 예약', 구독 회차는 '아침 커피 구독' (Errands, Detail 보드). 상세 보증금 줄은 굵게, 방문 줄에 날짜", async () => {
      const startAtMs = Date.UTC(2026, 11, 4, 10, 0); // KST 12월 4일 금요일 19시
      const reserve = await errand(
        { kind: "reservation", status: "running", amountAokrw: 20_000n * WON, quote: quote({ title: "강남 화로", serviceName: "예약 서비스", sub: "예약 서비스", payeeLabel: "강남 화로 (예약 서비스)", amountAokrw: (20_000n * WON).toString(), quoteParams: { startAtMs, partySize: 4 }, lines: [{ label: "보증금", qty: 1, unitAokrw: (20_000n * WON).toString(), amountAokrw: (20_000n * WON).toString() }] }) },
        { kind: "reservation", status: "running" },
      );
      const view = svc.view(reserve, { detail: true, events: [{ type: "consent_used", substep: null, atMs: clock.now }, { type: "paid", substep: null, atMs: clock.now }] });
      expect(view.title).toBe("강남 화로 예약");
      expect(view.detail?.subtitle).toBe("12월 4일(금) 오후 7:00, 4명");
      expect(view.detail?.lines).toEqual([{ label: "보증금", value: "20,000원", tone: "strong" }]);
      expect(view.detail?.steps.find((st) => st.label === "방문")).toMatchObject({ at: "12월 4일(금) 오후 7:00", state: "todo" });
      const sub = await errand({ kind: "subscription_charge", status: "done", quote: quote({ title: "아메리카노 1회차", subscription: { subscriptionId: "s", round: 1, atMs: clock.now, nextAtMs: null, label: "아침 커피", productName: "아메리카노" } }) }, { kind: "subscription_charge" });
      expect(svc.view(sub).title).toBe("아침 커피 구독");
    });

    it("주문 카드: 고를 옵션이 없는 메뉴(hasOptions false)는 옵션 바꾸기 버튼이 없고 hasOptions가 카드에 간다 (DR-101)", async () => {
      const orderQuote = (extra: { hasOptions?: boolean }) => quote({ quoteParams: { kind: "order", qty: 1, optionIds: [] }, ...extra });
      const none = await svc.confirm(await errand({ status: "awaiting_confirm", quote: orderQuote({ hasOptions: false }) }, { status: "awaiting_confirm" }), "pay");
      expect(none.editOptions).toBeUndefined();
      expect(none.hasOptions).toBe(false);
      const some = await svc.confirm(await errand({ status: "awaiting_confirm", quote: orderQuote({ hasOptions: true }) }, { status: "awaiting_confirm" }), "pay");
      expect(some.editOptions).toEqual({ label: "옵션 바꾸기" });
      expect(some.hasOptions).toBe(true);
      const old = await svc.confirm(await errand({ status: "awaiting_confirm", quote: orderQuote({}) }, { status: "awaiting_confirm" }), "pay");
      expect(old.editOptions).toEqual({ label: "옵션 바꾸기" }); // 옛 심부름은 있는 것으로 본다
      expect(old.hasOptions).toBeUndefined();
    });

    it("열차: 견적 글에서 열차 칸, 날짜, 좌석, 합계 (Train 보드), 상세 제목 '서울 → 부산'과 결제 줄 (TrainTicket 보드)", async () => {
      const trainQuote = quote({
        title: "KTX",
        serviceName: "교통 서비스",
        sub: "교통 서비스",
        offerRef: "m:t:kor:ktx101:2026-12-05:0800|일반실|2|1",
        quoteParams: { kind: "train", seatClass: "일반실", seatCount: 2, together: true },
        lines: [{ label: "서울 08:00 출발, 부산 10:40 도착 KTX 일반실", qty: 2, unitAokrw: (30_000n * WON).toString(), amountAokrw: (60_000n * WON).toString() }],
        amountAokrw: (60_000n * WON).toString(),
      });
      const e = await errand({ kind: "train", amountAokrw: 60_000n * WON, quote: trainQuote }, { kind: "train" });
      const card = await svc.confirm(e, "pay", { withinPermission: true });
      expect(ConfirmCardSchema.safeParse(card).success).toBe(true);
      expect(card.editOptions).toBeUndefined(); // 옵션 바꾸기는 주문 카드만 (DR-70)
      expect(card).toMatchObject({
        say: "표 찾았어용. 이걸로 할까용?",
        train: { dep: { time: "08:00", station: "서울" }, arr: { time: "10:40", station: "부산" }, trainType: "KTX" },
        lines: [
          { label: "날짜", value: "12월 5일(토)" },
          { label: "좌석", value: "일반실 2장, 나란히" },
          { label: "합계", value: "60,000원", tone: "strong" },
        ],
        notes: [{ text: "교통 서비스 권한 안이에요" }],
        primary: { label: "이걸로 예매" },
        secondary: { label: "다른 시간" },
      });
      const view = svc.view({ ...e, status: "done" }, { detail: true });
      expect(view.title).toBe("서울 → 부산");
      expect(view.detail).toMatchObject({ subtitle: "12월 5일(토) 오전 8:00, 2명", train: { trainType: "KTX" }, lines: [{ label: "결제", value: "60,000원", tone: "strong" }] });
    });

    it("예약 환불 알림 글은 '가게 보증금' (PushMore 보드)", async () => {
      const e = await errand({ kind: "reservation", amountAokrw: 20_000n * WON, quote: quote({ title: "강남 화로", serviceName: "예약 서비스", payeeLabel: "강남 화로 (예약 서비스)", amountAokrw: (20_000n * WON).toString() }) }, { kind: "reservation" });
      expect(svc.refundedSay(e)).toBe("강남 화로 보증금 20,000원이 지갑으로 돌아왔어용.");
    });

    it("어제, 지난 날짜 묶음 글", async () => {
      const e = await errand();
      expect(svc.view({ ...e, createdAtMs: clock.now - 86_400_000 }).dayLabel).toBe("어제");
    });

    it("종류마다 아이콘", async () => {
      const kinds: Array<[ErrandKind, string]> = [["reservation", "reserve"], ["subscription_charge", "subscribe"], ["train", "train"], ["call_shop", "phone"], ["sell", "tag"]];
      for (const [kind, icon] of kinds) expect(svc.view(await errand({ kind })).icon).toBe(icon);
    });
  });

  describe("blocked (보드 글 그대로, 토큰 없음)", () => {
    const NOTE = { icon: "shield", text: "보내기 전에 마루 체인에 물어봐서 돈은 안 나갔어요", chain: true };
    const quit = { label: "그만둘래", action: { do: "decline" } };
    const orderOf = (amount: bigint) => errand({ amountAokrw: amount, quote: quote({ amountAokrw: amount.toString() }) });

    it("기간 합계 초과: 합쳐서 쓸 돈, 지금까지 씀(serviceStatus used), 이번 주문 (blocked.md)", async () => {
      const card = await svc.blocked(await orderOf(12_000n * WON), "CHAIN_SERVICE_PERIOD_LIMIT", { periodLimitAokrw: 100_000n * WON, usedAokrw: 96_500n * WON });
      expect(ConfirmCardSchema.safeParse(card).success).toBe(true);
      expect(card).toMatchObject({
        action: "none",
        variant: "blocked",
        say: "못 갔어용. 주문 서비스에서 합쳐서 쓸 돈이 모자라용.",
        lines: [
          { label: "합쳐서 쓸 돈", value: "100,000원" },
          { label: "지금까지 씀", value: "96,500원" },
          { label: "이번 주문", value: "12,000원", tone: "danger" },
        ],
        notes: [NOTE],
        primary: { label: "한도 늘리기", action: { do: "resume" } },
        secondary: quit,
      });
      expect(card.consentToken).toBeUndefined();
    });

    it("값을 못 읽었으면 그 줄을 만들지 않는다 (지어내지 않는다)", async () => {
      const card = await svc.blocked(await orderOf(12_000n * WON), "CHAIN_SERVICE_PERIOD_LIMIT", { periodLimitAokrw: 100_000n * WON });
      expect(card.lines.map((l) => l.label)).toEqual(["합쳐서 쓸 돈", "이번 주문"]);
    });

    it("한 번에 쓸 돈 넘음 (blocked-more.md)", async () => {
      const card = await svc.blocked(await orderOf(62_000n * WON), "CHAIN_PER_TX_LIMIT", { perTxLimitAokrw: 50_000n * WON });
      expect(card.say).toBe("62,000원이라 한 번에 쓸 돈 50,000원을 넘어서 못 갔어용.");
      expect(card.lines).toEqual([{ label: "한 번에 쓸 돈", value: "50,000원" }]);
      expect(card.notes).toEqual([NOTE]);
    });

    it("서비스 꺼짐: 켜러 가기는 그 서비스 권한 화면으로", async () => {
      const card = await svc.blocked(await errand(), "CHAIN_SERVICE_DISABLED");
      expect(card).toMatchObject({
        say: "주문 서비스가 꺼져 있어서 못 갔어용.",
        lines: [{ label: "주문 서비스", value: "꺼짐" }],
        primary: { label: "켜러 가기", action: { do: "open", to: "perms/[serviceId]", id: "order-mock" } },
        secondary: quit,
      });
    });

    it("쉬는 중: 용이 이름과 조사 (사용자 이름은 users에서), 멈춘 때 줄은 만들지 않는다", async () => {
      const named = new CardsService(consent, { get: async () => ({ yongiName: "꽃용이" }) } as unknown as UsersService, clock);
      const card = await named.blocked(await errand(), "CHAIN_PAUSED");
      expect(card).toMatchObject({ say: "꽃용이가 쉬는 중이라 못 갔어용.", lines: [{ label: "꽃용이", value: "쉬는 중" }], primary: { label: "다시 깨우기", action: { do: "unpause" } } });
    });

    it("본인 인증: 글과 방패 문장이 다르다 (마루 체인이 막아서)", async () => {
      const card = await svc.blocked(await errand(), "CHAIN_KYC");
      expect(card).toMatchObject({
        say: "본인 인증을 해야 돈을 쓸 수 있어용.",
        lines: [{ label: "본인 인증", value: "안 됨" }],
        notes: [{ icon: "shield", text: "마루 체인이 막아서 돈은 안 나갔어요", chain: true }],
        primary: { label: "인증하러 가기", action: { do: "open", to: "verify-identity" } },
        secondary: { label: "나중에", action: { do: "decline" } },
      });
    });

    it("잔액 부족: 지갑에 있는 돈, 모자란 돈 (no-funds.md), 방패 문장 없음", async () => {
      const e = await errand({ kind: "reservation", amountAokrw: 20_000n * WON, quote: quote({ amountAokrw: (20_000n * WON).toString() }) }, { kind: "reservation" });
      const card = await svc.blocked(e, "CHAIN_INSUFFICIENT_FUNDS", { balanceAokrw: 12_000n * WON });
      expect(card).toMatchObject({
        say: "지갑에 돈이 모자라서 못 갔어용.",
        lines: [
          { label: "보증금", value: "20,000원" },
          { label: "지갑에 있는 돈", value: "12,000원" },
          { label: "모자란 돈", value: "8,000원", tone: "danger", divider: true },
        ],
        notes: [],
        primary: { label: "지갑 채우기", action: { do: "open", to: "me/topup" } },
        secondary: quit,
      });
    });

    it("시안에 카드가 없는 코드는 줄과 주 버튼 없이 말과 그만둘래만 (시안 요청 대상)", async () => {
      for (const code of ["CHAIN_SERVICE_PER_TX", "CHAIN_SERVICE_EXPIRED", "CHAIN_NOT_ENROLLED", "CHAIN_LIMIT_UNSET"] as const) {
        const card = await svc.blocked(await errand(), code);
        expect(ConfirmCardSchema.safeParse(card).success, code).toBe(true);
        expect(card.lines, code).toEqual([]);
        expect(card.primary, code).toBeUndefined();
        expect(card.secondary, code).toEqual(quit);
      }
    });

    it("주문이 아닌 종류는 시안에 출처가 없는 '이번 ...' 줄을 만들지 않고, 잔액 부족의 첫 줄은 예약(보증금)만", async () => {
      const train = await errand({ kind: "train" }, { kind: "train" });
      expect((await svc.blocked(train, "CHAIN_SERVICE_PERIOD_LIMIT", { periodLimitAokrw: 5n * WON, usedAokrw: 1n * WON })).lines.map((l) => l.label)).toEqual(["합쳐서 쓸 돈", "지금까지 씀"]);
      const order = await errand();
      expect((await svc.blocked(order, "CHAIN_INSUFFICIENT_FUNDS", { balanceAokrw: 1n * WON })).lines.map((l) => l.label)).toEqual(["지갑에 있는 돈", "모자란 돈"]);
    });

    it("보드가 없는 코드의 말은 errors.md 용이 말 그대로", async () => {
      const says: Array<[string, string]> = [
        ["CHAIN_SERVICE_PER_TX", "주문 서비스에서 한 번에 쓸 돈을 넘어용"],
        ["CHAIN_SERVICE_EXPIRED", "주문 서비스 권한이 끝났어용"],
        ["CHAIN_NOT_ENROLLED", "용이 준비가 덜 끝났어용"],
        ["CHAIN_LIMIT_UNSET", "한도 설정이 덜 끝났어용"],
        ["INTERNAL", "앗, 뭔가 꼬였어용"],
      ];
      for (const [code, say] of says) expect((await svc.blocked(await errand(), code as never)).say, code).toBe(say);
    });
  });
});
