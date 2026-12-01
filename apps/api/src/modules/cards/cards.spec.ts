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
        say: "주문 서비스에 9,500원 들고 다녀올까용?",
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
      expect(running.live).toEqual({ startedAtMs: clock.now, note: "주문 서비스, 오후 12:10" });
      expect(running.amount).toBeUndefined();
    });

    it("견적이 없으면 제목은 심부름, 상세는 줄을 견적에서 만든다 (detail은 요청할 때만)", async () => {
      expect(svc.view(await errand({ quote: null })).title).toBe("심부름");
      const detail = svc.view(await errand(), { detail: true }).detail;
      expect(detail?.lines).toEqual([
        { label: "김밥 2줄", value: "7,000원" },
        { label: "어묵", value: "2,500원" },
      ]);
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
});
