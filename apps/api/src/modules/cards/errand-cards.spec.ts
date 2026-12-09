import { ConfirmCardSchema, LiveCardViewSchema } from "@yongi/shared";
import type { ErrandKind, ErrandStatus } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testConfig } from "../../../test/config";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertErrand, insertUser } from "../../../test/fixtures";
import { ConsentRepository } from "../consent/consent.repository";
import { ConsentService } from "../consent/consent.service";
import { JobsService } from "../jobs/jobs.service";
import type { UsersService } from "../users/users.service";
import { buildBlockedCard } from "./blocked-card";
import { buildSteps } from "./detail-steps";
import { CardsService } from "./cards.service";
import type { ErrandRecord } from "./errand-record";
import { StoredQuoteSchema } from "./errand-record";
import { buildLiveCard, storeConfirmedText } from "./live-card";

const WON = 10n ** 18n;
const HASH = "0x" + "ab".repeat(32);
const START = Date.UTC(2026, 11, 11, 10, 0); // 12월 11일 금요일 19시 KST
const quote = (over: Record<string, unknown> = {}) => ({
  title: "강남 화로 예약",
  sub: "예약 서비스",
  serviceName: "예약 서비스",
  payeeLabel: "강남 화로 (예약 서비스)",
  amountAokrw: (20_000n * WON).toString(),
  quoteHash: HASH,
  quoteParams: { startAtMs: START, partySize: 2 },
  refundDeadlineMs: START - 24 * 3_600_000,
  lines: [{ label: "보증금", qty: 1, unitAokrw: (20_000n * WON).toString(), amountAokrw: (20_000n * WON).toString() }],
  ...over,
});

describe("심부름 카드 (DR-33, 38, 39, 41, 43, 49)", () => {
  let t: TestDb;
  let svc: CardsService;
  let userId: string;
  const clock = { now: 1_800_000_000_000, nowMs() { return this.now; } };

  beforeAll(async () => {
    t = await createTestDb();
    const jobs = new JobsService(testConfig({ databaseUrl: t.url }));
    svc = new CardsService(new ConsentService(new ConsentRepository(t.db), testConfig(), clock, jobs), {} as UsersService, clock);
    userId = await insertUser(t.db);
  });
  afterAll(async () => {
    await t.drop();
  });

  async function errand(over: Partial<ErrandRecord> = {}, row: { status?: ErrandStatus; kind?: ErrandKind } = {}): Promise<ErrandRecord> {
    const kind = row.kind ?? "reservation";
    const id = await insertErrand(t.db, userId, { serviceId: "reservation-mock", kind, ...(row.status === undefined ? {} : { status: row.status }) });
    return { id, userId, kind, status: row.status ?? "waiting_external", substep: null, serviceId: "reservation-mock", amountAokrw: 20_000n * WON, quote: quote(), errorCode: null, createdAtMs: clock.now, ...over };
  }

  describe("DR-33 꼬리표와 한 줄", () => {
    it.each([
      ["planning", "준비 중", "muted"],
      ["awaiting_confirm", "확인 기다림", "muted"],
      ["running", "하는 중", "muted"],
      ["waiting_external", "밖에서 기다림", "muted"],
      ["needs_info", "물어볼 게 있음", "muted"],
      ["done", "다녀옴", "muted"],
      ["failed", "못 감", "danger"],
      ["blocked", "막혔어요", "danger"],
      ["cancelled", "취소됨", "muted"],
    ] as const)("%s는 \"%s\" (%s)", async (status, label, tone) => {
      expect(svc.view(await errand({ status }, { status })).statusTag).toEqual({ label, tone });
    });

    it("하는 중 행의 한 줄: 서명 기다림, 확인하는 중, 가는 중, 밖에서 기다림", async () => {
      expect(svc.view(await errand({ status: "running", substep: "signing" }, { status: "running" })).live?.note).toBe("서명을 기다리고 있어요");
      expect(svc.view(await errand({ status: "running", substep: "submitted" }, { status: "running" })).live?.note).toBe("결제 결과를 기다리고 있어요");
      expect(svc.view(await errand({ status: "running", substep: null }, { status: "running" })).live?.note).toBe("가는 중이에요");
      expect(svc.view(await errand({ status: "waiting_external", substep: "held" })).live?.note).toBe("도착해서 기다리고 있어요");
    });

    it("환불된 심부름은 상태 꼬리표 그대로, 금액 옆 보조 꼬리표 \"환불됨\"이 따로 붙고 금액은 취소선 없이 둔다", async () => {
      const view = svc.view(await errand({ status: "cancelled", refunded: true }, { status: "cancelled" }));
      expect(view).toMatchObject({ statusTag: { label: "취소됨", tone: "muted" }, amountTag: { label: "환불됨", tone: "muted" }, amount: "20,000원" });
      expect(view.struck).toBe(true); // 취소됨 행의 취소선은 서버 값 그대로 (환불됨 때문에 바뀌지 않는다)
      expect(svc.view(await errand({ status: "cancelled" }, { status: "cancelled" })).amountTag).toBeUndefined();
    });
  });

  describe("CancelLate (DR-41): 환불 기한이 지난 취소 카드", () => {
    it("제목, 설명, 못 돌려받는 돈 줄(견적 금액), 그래도 취소, 그대로 둘래. 용이 칩 글과 환불 방패 글, 돌려받는 돈 줄은 없다", async () => {
      const e = await errand();
      const card = await svc.confirm(e, "cancel", { noRefund: true });
      expect(ConfirmCardSchema.safeParse(card).success).toBe(true);
      expect(card).toMatchObject({
        action: "cancel",
        noRefund: true,
        title: "지금 취소하면",
        say: "취소 기한이 지나서 보증금 20,000원은 돌려받지 못해요.",
        lines: [{ label: "못 돌려받는 돈", value: "20,000원" }],
        notes: [],
        primary: { label: "그래도 취소", action: { do: "cancel" } },
        secondary: { label: "그대로 둘래", action: { do: "dismiss" } },
      });
      expect(card.lines.some((l) => l.label === "돌려받는 돈")).toBe(false);
      expect(card.consentToken?.length).toBeGreaterThan(30);
    });

    it("금액은 견적의 bigint 값에서만 온다 (소수 단위 큰 금액도 그대로)", async () => {
      const card = await svc.confirm(await errand({ quote: quote({ amountAokrw: (1_234_567n * WON).toString() }) }), "cancel", { noRefund: true });
      expect(card.lines).toEqual([{ label: "못 돌려받는 돈", value: "1,234,567원" }]);
      expect(card.say).toBe("취소 기한이 지나서 보증금 1,234,567원은 돌려받지 못해요.");
    });

    it("환불 있는 취소 카드와 토큰이 다르다: 환불 있는 토큰은 환불 없는 취소에 쓸 수 없다 (내용 해시가 모양을 묶는다)", async () => {
      const e = await errand();
      expect(svc.payloadHash(e, "cancel", "no-refund")).not.toBe(svc.payloadHash(e, "cancel"));
      const refundable = await svc.confirm(e, "cancel");
      expect(refundable.noRefund).toBeUndefined();
      expect(refundable.lines[0]).toMatchObject({ label: "돌려받는 돈" });
    });
  });

  describe("Checking (DR-43), StoreConfirmed (DR-41) 진행 카드", () => {
    it("checking: 꼬리표 \"확인하는 중\"(muted)과 한 줄뿐, 줄과 버튼과 시간은 없다", async () => {
      const e = await errand({ status: "running", substep: "submitted", kind: "order", quote: quote({ title: "점심, 김밥 외 1개", serviceName: "주문 서비스", payeeLabel: undefined, quoteParams: undefined }) }, { status: "running", kind: "order" });
      const live = svc.live(e, "checking");
      expect(LiveCardViewSchema.safeParse(live).success).toBe(true);
      expect(live).toEqual({ errandId: e.id, state: "checking", icon: "order", title: "점심, 김밥 외 1개", sub: "주문 서비스", tag: { label: "확인하는 중", tone: "muted" }, note: "결제 결과를 기다리고 있어요" });
    });

    it("confirmed: \"예약 됨\"(good), 가게 이름과 때, 보증금과 취소 기한 줄", async () => {
      const live = svc.live(await errand(), "confirmed");
      expect(LiveCardViewSchema.safeParse(live).success).toBe(true);
      expect(live).toMatchObject({
        state: "confirmed",
        icon: "reserve",
        title: "강남 화로",
        sub: "12월 11일(금) 오후 7:00 · 2명",
        tag: { label: "예약 됨", tone: "good" },
        lines: [{ label: "보증금", value: "20,000원", tone: "strong" }, { label: "취소 기한", value: "12월 10일(목) 오후 7:00까지", tone: "strong" }],
      });
    });

    it("confirmed: 환불 기한을 모르면 취소 기한 줄이 없다", async () => {
      const live = svc.live(await errand({ quote: quote({ refundDeadlineMs: undefined }) }), "confirmed");
      expect(live.lines).toEqual([{ label: "보증금", value: "20,000원", tone: "strong" }]);
    });

    it("가게가 확인했다는 용이 말", () => {
      expect(storeConfirmedText("강남 화로")).toBe("강남 화로가 예약을 확인했어용. 보증금도 냈어용.");
      expect(storeConfirmedText("역삼 숯불")).toBe("역삼 숯불이 예약을 확인했어용. 보증금도 냈어용.");
    });

    it("buildLiveCard가 직접 부르는 기존 모드는 그대로 (paying, waiting, done)", async () => {
      const e = await errand();
      const stored = StoredQuoteSchema.parse(e.quote);
      expect(buildLiveCard(e, stored, "done", null, clock.now).state).toBe("done");
      expect(buildLiveCard(e, stored, "waiting", "held", clock.now).state).toBe("waiting");
    });
  });

  describe("막힘 카드: 다 팔림, 없어진 후보 (DR-39)", () => {
    it("OFFER_SOLD_OUT: 제목 없이 용이 말, 다시 찾기(주)와 그만, 줄과 방패 글 없음", async () => {
      const e = await errand({ status: "blocked" }, { status: "blocked" });
      const card = buildBlockedCard(e, StoredQuoteSchema.parse(e.quote), "OFFER_SOLD_OUT", {});
      expect(card).toMatchObject({ action: "none", variant: "blocked", say: "방금 다 팔렸어용.", lines: [], notes: [], primary: { label: "다시 찾기", action: { do: "send", text: "다시 찾아줘" } }, secondary: { label: "그만", action: { do: "decline" } } });
      expect(card.title).toBeUndefined();
      expect(ConfirmCardSchema.safeParse(card).success).toBe(true);
    });

    it("OFFER_NOT_FOUND", async () => {
      const e = await errand({ status: "blocked" }, { status: "blocked" });
      expect(buildBlockedCard(e, StoredQuoteSchema.parse(e.quote), "OFFER_NOT_FOUND", {})).toMatchObject({ say: "이 후보가 사라졌어용. 다시 찾아볼까용?", primary: { label: "다시 찾기" }, secondary: { label: "그만" } });
    });
  });

  describe("DetailRefund (DR-49) 상세", () => {
    const events = (kinds: string[]) => kinds.map((type, i) => ({ type, substep: null, atMs: Date.UTC(2026, 11, 2, 0, 0) + i * 120_000 }));

    it("환불된 예약의 단계는 보냄, 취소함, 돌아옴 (돌아옴이 지금 줄)", async () => {
      const e = await errand({ status: "cancelled", refunded: true }, { status: "cancelled" });
      const steps = buildSteps(e, StoredQuoteSchema.parse(e.quote), events(["consent_used", "paid", "cancel_requested", "refunded"]));
      expect(steps.map((s) => [s.label, s.state])).toEqual([["보증금 20,000원 보냄", "done"], ["예약 취소함", "done"], ["보증금 20,000원 돌아옴", "now"]]);
    });

    it("환불 영수증이 있으면 상세에 돌려받음 줄 (영수증 금액 글에서 부호만 뗀다)", async () => {
      const e = await errand({ status: "cancelled", refunded: true }, { status: "cancelled" });
      const view = svc.view(e, { detail: true, events: events(["consent_used", "paid", "cancel_requested", "refunded"]), refundReceipt: { amount: "+20,000원" } });
      expect(view.detail?.refund).toEqual({ label: "돌려받음", value: "20,000원" });
      expect(svc.view(e, { detail: true }).detail?.refund).toBeUndefined();
    });
  });
});
