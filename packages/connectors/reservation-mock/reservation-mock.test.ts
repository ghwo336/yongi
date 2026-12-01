import { describe, expect, it } from "vitest";
import { onchainServiceId, wonToAokrw } from "@yongi/shared";
import { kstStartMs } from "../core/kst";
import { at, createMemoryMockPort, makeCtx, makePaid } from "../core/testing";
import type { MemoryMockPort } from "../core/testing";
import {
  RESERVATION_HOLD_MS, RESERVATION_REFUND_BEFORE_START_MS, reservationMock,
} from "./index";

const won = wonToAokrw;
const FRIDAY_7PM = kstStartMs("2026-12-11", "19:00") ?? 0;
const HOUR = 60 * 60 * 1000;

function setup(patch: Parameters<MemoryMockPort["setSwitches"]>[1] = {}) {
  const mock = createMemoryMockPort();
  mock.setSwitches("reservation-mock", patch);
  return { mock, ctx: makeCtx({ mock }) };
}
const params = (startAtMs = FRIDAY_7PM, partySize = 4) => ({ kind: "reservation" as const, startAtMs, partySize });

describe("reservation-mock 검색", () => {
  it("강남역 근처 금요일 7시 4명: 시안의 세 곳이 이 순서로, 보증금과 시간", async () => {
    const { ctx } = setup();
    const found = await reservationMock.search(
      { kind: "reservation", constraints: { area: "강남역", date: "2026-12-11", time: "19:00", partySize: 4 } },
      ctx,
    );
    expect(found.map((c) => c.title.text)).toEqual(["강남 화로", "역삼 숯불집", "논현 고기상회"]);
    expect(found.map((c) => c.priceAokrw)).toEqual([won(20000n), won(30000n), 0n]);
    expect(found.map((c) => c.available)).toEqual([true, true, false]);
    expect(found[0]?.startAtMs).toBe(FRIDAY_7PM);
    expect(found[0]?.offerRef).toBe("gangnam-hwaro@2026-12-11");
    expect(found[2]?.sub?.text).toBe("가능한 시간 19:30");
    expect(found.every((c) => c.confirmBy === "online")).toBe(true);
  });
  it("지역이 다르면 빈 목록, 전화 확인 가게는 confirmBy call과 placeRef", async () => {
    const { ctx } = setup();
    expect(await reservationMock.search({ kind: "reservation", constraints: { area: "부산" } }, ctx)).toEqual([]);
    const call = await reservationMock.search({ kind: "reservation", constraints: { area: "테스트" } }, ctx);
    expect(call[0]).toMatchObject({ confirmBy: "call", placeRef: "test-call-shop" });
  });
  it("자리 없음 비율 1이면 모두 available false", async () => {
    const { ctx } = setup({ soldOutRate: 1 });
    const found = await reservationMock.search({ kind: "reservation", constraints: { area: "강남역", date: "2026-12-11", time: "19:00" } }, ctx);
    expect(found.every((c) => !c.available)).toBe(true);
  });
  it("getOffer: 빈 시간과 없는 장소", async () => {
    const { ctx } = setup();
    const offer = await reservationMock.getOffer("nonhyeon-gogi@2026-12-11", ctx);
    expect(offer.options?.[0]).toMatchObject({ id: "19:30", available: true, startAtMs: kstStartMs("2026-12-11", "19:30") });
    await expect(reservationMock.getOffer("nope", ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("reservation-mock 견적", () => {
  it("보증금 견적은 bigint, 취소 기한(해시 밖)과 결정적 해시", async () => {
    const { ctx } = setup();
    const q = await reservationMock.quote("gangnam-hwaro@2026-12-11", params(), ctx);
    expect(q.amountAokrw).toBe(won(20000n));
    expect(typeof q.amountAokrw).toBe("bigint");
    expect(q.cancelPolicy?.refundableUntilMs).toBe(FRIDAY_7PM - RESERVATION_REFUND_BEFORE_START_MS);
    expect((await reservationMock.quote("gangnam-hwaro", params(), ctx)).quoteHash).toBe(q.quoteHash);
    expect((await reservationMock.quote("gangnam-hwaro", params(FRIDAY_7PM, 3), ctx)).quoteHash).not.toBe(q.quoteHash);
  });
  it("없는 시간, 지난 시각, 잘못된 입력", async () => {
    const { ctx } = setup();
    await expect(reservationMock.quote("gangnam-hwaro", params(FRIDAY_7PM + 30 * 60_000), ctx)).rejects.toMatchObject({ code: "SOLD_OUT" });
    await expect(reservationMock.quote("gangnam-hwaro", params(ctx.now.getTime() - 1), ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(reservationMock.quote("gangnam-hwaro", params(FRIDAY_7PM, 0), ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("자리 없음 스위치는 SOLD_OUT, 가격 바뀜은 보증금과 해시를 바꾼다, 꺼짐은 UNAVAILABLE", async () => {
    const { mock, ctx } = setup();
    const before = await reservationMock.quote("gangnam-hwaro", params(), ctx);
    mock.setSwitches("reservation-mock", { priceChanged: true });
    const after = await reservationMock.quote("gangnam-hwaro", params(), ctx);
    expect(after.amountAokrw).toBe(won(22000n));
    expect(after.quoteHash).not.toBe(before.quoteHash);
    mock.setSwitches("reservation-mock", { priceChanged: false, soldOutRate: 1 });
    await expect(reservationMock.quote("gangnam-hwaro", params(), ctx)).rejects.toMatchObject({ code: "SOLD_OUT" });
    mock.setSwitches("reservation-mock", { soldOutRate: 0, enabled: false });
    await expect(reservationMock.quote("gangnam-hwaro", params(), ctx)).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });
  it("체인 서비스 id", () => {
    expect(reservationMock.onchainServiceId).toBe(onchainServiceId("reservation-mock"));
  });
});

describe("reservation-mock 보류", () => {
  it("10분 보류, 같은 errandRef와 견적이면 같은 보류 (멱등), 만료 뒤엔 새 보류", async () => {
    const { mock, ctx } = setup();
    const q = await reservationMock.quote("gangnam-hwaro", params(), ctx);
    const h1 = await reservationMock.hold!("e1", q, ctx);
    expect(h1.expiresAtMs).toBe(ctx.now.getTime() + RESERVATION_HOLD_MS);
    expect(await reservationMock.hold!("e1", q, at(ctx, 5 * 60_000))).toEqual(h1);
    expect(mock.states.size).toBe(1);
    const h2 = await reservationMock.hold!("e1", q, at(ctx, RESERVATION_HOLD_MS + 1));
    expect(h2.holdRef).not.toBe(h1.holdRef);
  });
  it("전화 확인 가게는 hold 안 됨, 자리 없음이면 SOLD_OUT, 견적이 바뀌면 PRICE_CHANGED", async () => {
    const { mock, ctx } = setup();
    const call = await reservationMock.quote("test-call-shop", params(), ctx);
    await expect(reservationMock.hold!("e1", call, ctx)).rejects.toMatchObject({ code: "UNAVAILABLE" });
    const q = await reservationMock.quote("gangnam-hwaro", params(), ctx);
    await expect(reservationMock.hold!("e2", { ...q, amountAokrw: 1n }, ctx)).rejects.toMatchObject({ code: "PRICE_CHANGED" });
    mock.setSwitches("reservation-mock", { soldOutRate: 1 });
    await expect(reservationMock.hold!("e3", q, ctx)).rejects.toMatchObject({ code: "SOLD_OUT" });
  });
  it("결제 전 보류 취소(hold.expire)는 환불 없음", async () => {
    const { mock, ctx } = setup();
    const q = await reservationMock.quote("gangnam-hwaro", params(), ctx);
    await reservationMock.hold!("e1", q, ctx);
    expect(await reservationMock.cancel!("e1", ctx)).toEqual({ cancelled: true, refundable: false });
    expect(mock.refunds).toHaveLength(0);
  });
});

describe("reservation-mock 접수와 진행", () => {
  it("place 뒤 held, 확인 지연 뒤 confirmed_by_shop, 방문 전 upcoming, 방문 뒤 visited+done", async () => {
    const { ctx } = setup({ confirmDelaySec: 10 });
    const q = await reservationMock.quote("gangnam-hwaro", params(), ctx);
    await reservationMock.hold!("e1", q, ctx);
    const placed = await reservationMock.place("e1", q, makePaid("e1", q), ctx);
    expect(placed.substep).toBe("held");
    expect(placed.nextStepAtMs).toBe(ctx.now.getTime() + 10_000);
    expect((await reservationMock.status!("e1", at(ctx, 10_000))).substep).toBe("confirmed_by_shop");
    expect((await reservationMock.status!("e1", at(ctx, 20_000))).substep).toBe("upcoming");
    expect(await reservationMock.status!("e1", at(ctx, FRIDAY_7PM - ctx.now.getTime() + 1))).toEqual({ substep: "visited", outcome: "done" });
  });
  it("place는 멱등, 증거가 다르면 PRICE_CHANGED", async () => {
    const { mock, ctx } = setup();
    const q = await reservationMock.quote("gangnam-hwaro", params(), ctx);
    const first = await reservationMock.place("e1", q, makePaid("e1", q), ctx);
    expect((await reservationMock.place("e1", q, makePaid("e1", q), at(ctx, 1000))).externalRef).toBe(first.externalRef);
    expect(mock.states.size).toBe(1);
    await expect(reservationMock.place("e2", q, { ...makePaid("e2", q), amountAokrw: 0n }, ctx)).rejects.toMatchObject({ code: "PRICE_CHANGED" });
  });
  it("가게 확정 거절(비율 1): rejected, 취소하면 환불", async () => {
    const { mock, ctx } = setup({ rejectRate: 1, confirmDelaySec: 10 });
    const q = await reservationMock.quote("gangnam-hwaro", params(), ctx);
    await reservationMock.place("e1", q, makePaid("e1", q), ctx);
    expect(await reservationMock.status!("e1", at(ctx, 10_000))).toEqual({ outcome: "rejected" });
    // 기한이 지난 뒤에도 가게 거절이면 환불
    expect(await reservationMock.cancel!("e1", at(ctx, FRIDAY_7PM - ctx.now.getTime() - HOUR))).toEqual({ cancelled: true, refundable: true });
    expect(mock.refunds).toHaveLength(1);
  });
});

describe("reservation-mock 취소", () => {
  async function placed(patch = {}) {
    const s = setup(patch);
    const q = await reservationMock.quote("gangnam-hwaro", params(), s.ctx);
    await reservationMock.place("e1", q, makePaid("e1", q), s.ctx);
    return s;
  }
  it("기한 안 취소는 환불, 두 번 불러도 환불 한 번", async () => {
    const { mock, ctx } = await placed();
    expect(await reservationMock.cancel!("e1", ctx)).toEqual({ cancelled: true, refundable: true });
    expect(await reservationMock.cancel!("e1", at(ctx, 1000))).toEqual({ cancelled: true, refundable: true });
    expect(mock.refunds).toHaveLength(1);
    expect(await reservationMock.status!("e1", ctx)).toEqual({});
  });
  it("기한 뒤 취소는 되지만 환불 없음", async () => {
    const { mock, ctx } = await placed();
    const late = at(ctx, FRIDAY_7PM - RESERVATION_REFUND_BEFORE_START_MS - ctx.now.getTime() + 1);
    expect(await reservationMock.cancel!("e1", late)).toEqual({ cancelled: true, refundable: false });
    expect(mock.refunds).toHaveLength(0);
  });
  it("보증금 0원 견적은 거절한다 (Q-69, ErrandRouter BadAmount)", async () => {
    const s = setup();
    const start = kstStartMs("2026-12-11", "19:30") ?? 0;
    await expect(reservationMock.quote("nonhyeon-gogi", params(start), s.ctx)).rejects.toMatchObject({ code: "UNAVAILABLE" });
    const offer = await reservationMock.getOffer("nonhyeon-gogi@2026-12-11", s.ctx);
    expect(offer.fields["cancelPolicy"]).toEqual({ source: "reservation-mock", text: "보증금이 없어요" });
  });
  it("방문 뒤는 already_done, 없는 예약은 NOT_FOUND", async () => {
    const { ctx } = await placed({ confirmDelaySec: 1 });
    expect(await reservationMock.cancel!("e1", at(ctx, FRIDAY_7PM - ctx.now.getTime() + 1))).toEqual({ cancelled: false, reason: "already_done" });
    await expect(reservationMock.cancel!("nope", ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("reservation-mock 보류 만료와 경주 (M2)", () => {
  it("hold.expire의 cancel 뒤 같은 errandRef로 새 보류, 두 번 cancel도 안전", async () => {
    const { mock, ctx } = setup();
    const q = await reservationMock.quote("gangnam-hwaro", params(), ctx);
    const h1 = await reservationMock.hold!("e1", q, ctx);
    expect(await reservationMock.cancel!("e1", at(ctx, RESERVATION_HOLD_MS))).toEqual({ cancelled: true, refundable: false });
    expect(await reservationMock.cancel!("e1", at(ctx, RESERVATION_HOLD_MS + 1))).toEqual({ cancelled: true, refundable: false });
    expect(await reservationMock.status!("e1", ctx)).toEqual({});
    const h2 = await reservationMock.hold!("e1", q, at(ctx, RESERVATION_HOLD_MS + 2));
    expect(h2.holdRef).not.toBe(h1.holdRef);
    expect(mock.refunds).toHaveLength(0);
  });
  it("보류를 놓은 뒤 결제가 도착하면 접수하고, 그 뒤 취소는 환불한다", async () => {
    const { mock, ctx } = setup();
    const q = await reservationMock.quote("gangnam-hwaro", params(), ctx);
    await reservationMock.hold!("e1", q, ctx);
    await reservationMock.cancel!("e1", at(ctx, RESERVATION_HOLD_MS));
    const placed = await reservationMock.place("e1", q, makePaid("e1", q), at(ctx, RESERVATION_HOLD_MS + 5));
    expect(placed.substep).toBe("held");
    expect(await reservationMock.cancel!("e1", at(ctx, RESERVATION_HOLD_MS + 10))).toEqual({ cancelled: true, refundable: true });
    expect(mock.refunds).toHaveLength(1);
  });
  it("결제된 뒤 접수된 예약에 hold는 안 된다", async () => {
    const { ctx } = setup();
    const q = await reservationMock.quote("gangnam-hwaro", params(), ctx);
    await reservationMock.place("e1", q, makePaid("e1", q), ctx);
    const q2 = await reservationMock.quote("gangnam-hwaro", params(FRIDAY_7PM, 3), ctx);
    await expect(reservationMock.hold!("e1", q2, ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("reservation-mock 꺼짐 뒤 접수 (M1), 세부 (minor 10)", () => {
  it("견적 뒤 스위치를 꺼도 place는 된다, 다른 quoteHash 반복은 PRICE_CHANGED", async () => {
    const { mock, ctx } = setup();
    const q = await reservationMock.quote("gangnam-hwaro", params(), ctx);
    mock.setSwitches("reservation-mock", { enabled: false });
    const placed = await reservationMock.place("e1", q, makePaid("e1", q), ctx);
    expect(placed.externalRef).toMatch(/^RM-/);
    expect((await reservationMock.place("e1", q, makePaid("e1", q), ctx)).externalRef).toBe(placed.externalRef);
    const other = await reservationMock.quote("gangnam-hwaro", params(FRIDAY_7PM, 3), { ...ctx, mock: createMemoryMockPort() });
    await expect(reservationMock.place("e1", other, makePaid("e1", other), ctx)).rejects.toMatchObject({ code: "PRICE_CHANGED" });
  });
  it("offerRef의 날짜와 다른 날 시각은 NOT_FOUND", async () => {
    const { ctx } = setup();
    await expect(reservationMock.quote("gangnam-hwaro@2026-12-12", params(), ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await reservationMock.quote("gangnam-hwaro@2026-12-11", params(), ctx)).amountAokrw).toBe(won(20000n));
  });
  it("전화 확인 가게 hold는 호출 잘못이라는 글", async () => {
    const { ctx } = setup();
    const call = await reservationMock.quote("test-call-shop", params(), ctx);
    await expect(reservationMock.hold!("e1", call, ctx)).rejects.toThrow(/잘못된 호출/);
  });
  it("방문 시각 뒤 취소는 already_done (확인 지연 중이어도)", async () => {
    const { ctx } = setup({ confirmDelaySec: 100000000 });
    const q = await reservationMock.quote("gangnam-hwaro", params(), ctx);
    await reservationMock.place("e1", q, makePaid("e1", q), ctx);
    expect(await reservationMock.cancel!("e1", at(ctx, FRIDAY_7PM - ctx.now.getTime()))).toEqual({ cancelled: false, reason: "already_done" });
  });
});
