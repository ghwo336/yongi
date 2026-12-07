import { describe, expect, it } from "vitest";
import { onchainServiceId, wonToAokrw } from "@yongi/shared";
import { ConnectorError } from "../core/errors";
import { kstStartMs } from "../core/kst";
import { buildQuote } from "../core/quote-hash";
import { at, createMemoryMockPort, makeCtx, makePaid } from "../core/testing";
import type { MemoryMockPort } from "../core/testing";
import { transportTimetable } from "../transport-timetable";
import { transportMock } from "./index";

const won = wonToAokrw;
const SAT_8 = kstStartMs("2026-12-12", "08:00") ?? 0;
const params = (over = {}) => ({ kind: "train" as const, seatClass: "일반실", seatCount: 2, together: true, ...over });
const TRAIN_REF = "t:서울:부산:2026-12-12:0800";

function setup(patch: Parameters<MemoryMockPort["setSwitches"]>[1] = {}) {
  const mock = createMemoryMockPort();
  mock.setSwitches("transport-mock", patch);
  const ctx = makeCtx({
    mock,
    lookup: { get: (serviceId, offerRef) => (serviceId === "transport-timetable" ? transportTimetable.getOffer(offerRef, makeCtx()) : Promise.reject(new Error("x"))) },
  });
  return { mock, ctx };
}

describe("transport-mock 좌석 선택지", () => {
  it("등급마다 한 장 값(bigint)과 매진 여부를 준다", async () => {
    const { ctx } = setup();
    const opts = await transportMock.offerOptions?.(TRAIN_REF, ctx);
    expect(opts?.map((o) => [o.id, o.priceAokrw, o.available])).toEqual([["일반실", won(50000n), true], ["특실", won(70000n), true]]);
  });
  it("이미 떠난 열차는 던지지 않고 전부 살 수 없다고 알린다", async () => {
    const { ctx } = setup();
    const opts = await transportMock.offerOptions?.("t:서울:부산:2020-01-01:0800", ctx);
    expect(opts?.map((o) => [o.id, o.available])).toEqual([["일반실", false], ["특실", false]]);
  });
  it("전부 매진이면 available false로 값은 남는다", async () => {
    const { ctx } = setup({ soldOutRate: 1 });
    const opts = await transportMock.offerOptions?.(TRAIN_REF, ctx);
    expect(opts?.every((o) => !o.available && o.priceAokrw !== undefined)).toBe(true);
  });
});

describe("transport-mock 견적", () => {
  it("시간표의 열차에 목 가격을 붙인다: 일반실 2장, bigint 합계, 출발 전 취소 정책", async () => {
    const { ctx } = setup();
    const q = await transportMock.quote(TRAIN_REF, params(), ctx);
    expect(q.amountAokrw).toBe(won(100000n));
    expect(typeof q.amountAokrw).toBe("bigint");
    expect(q.lines).toHaveLength(1);
    expect(q.lines[0]?.qty).toBe(2);
    expect(q.lines[0]?.label).toContain("서울 08:00 출발, 부산 10:40 도착");
    expect(q.cancelPolicy?.cancellableUntilMs).toBe(SAT_8);
  });
  it("해시는 결정적이고 좌석 수, 등급, 열차, 함께 앉기가 바뀌면 달라진다", async () => {
    const { ctx } = setup();
    const q = await transportMock.quote(TRAIN_REF, params(), ctx);
    expect((await transportMock.quote(TRAIN_REF, params(), ctx)).quoteHash).toBe(q.quoteHash);
    for (const [ref, p] of [[TRAIN_REF, params({ seatCount: 1 })], [TRAIN_REF, params({ seatClass: "특실" })], [TRAIN_REF, params({ together: false })], ["t:서울:부산:2026-12-12:0830", params()]] as const) {
      expect((await transportMock.quote(ref, p, ctx)).quoteHash).not.toBe(q.quoteHash);
    }
  });
  it("lookup이 없거나 열차가 없으면 거절, 잘못된 입력과 지난 열차", async () => {
    const { ctx } = setup();
    const { lookup: _omit, ...noLookup } = ctx;
    await expect(transportMock.quote(TRAIN_REF, params(), noLookup)).rejects.toMatchObject({ code: "UNAVAILABLE" });
    await expect(transportMock.quote("t:서울:부산:2026-12-12:0701", params(), ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(transportMock.quote(TRAIN_REF, params({ seatClass: "없는등급" }), ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(transportMock.quote(TRAIN_REF, params({ seatCount: 0 }), ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(transportMock.quote(TRAIN_REF, params({ seatCount: 2.5 }), ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(transportMock.quote(TRAIN_REF, params(), at(ctx, SAT_8 - ctx.now.getTime() + 1))).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("매진 스위치 SOLD_OUT, 가격 바뀜은 가격과 해시, 꺼짐 UNAVAILABLE", async () => {
    const { mock, ctx } = setup();
    const before = await transportMock.quote(TRAIN_REF, params(), ctx);
    mock.setSwitches("transport-mock", { priceChanged: true });
    const after = await transportMock.quote(TRAIN_REF, params(), ctx);
    expect(after.amountAokrw).toBe(won(110000n));
    expect(after.quoteHash).not.toBe(before.quoteHash);
    mock.setSwitches("transport-mock", { priceChanged: false, soldOutRate: 1 });
    await expect(transportMock.quote(TRAIN_REF, params(), ctx)).rejects.toMatchObject({ code: "SOLD_OUT" });
    mock.setSwitches("transport-mock", { soldOutRate: 0, enabled: false });
    await expect(transportMock.quote(TRAIN_REF, params(), ctx)).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });
  it("체인 서비스 id, hold 없음", () => {
    expect(transportMock.onchainServiceId).toBe(onchainServiceId("transport-mock"));
    expect(transportMock.hold).toBeUndefined();
  });
});

describe("transport-mock 예매와 취소", () => {
  async function booked(patch = {}, p = params()) {
    const s = setup(patch);
    const q = await transportMock.quote(TRAIN_REF, p, s.ctx);
    const placed = await transportMock.place("e1", q, makePaid("e1", q), s.ctx);
    return { ...s, q, placed };
  }
  it("place: ticketed, 출발 시각이 다음 단계, 열차와 좌석 줄, 목 좌석은 결정적", async () => {
    const { ctx, placed } = await booked();
    expect(placed).toMatchObject({ substep: "ticketed", nextStepAtMs: SAT_8 });
    expect(placed.externalRef).toMatch(/^TM-/);
    expect(placed.info?.map((i) => i.label)).toEqual(["열차", "좌석"]);
    const again = await booked();
    expect(again.placed.info).toEqual(placed.info);
    expect(await transportMock.status!("e1", at(ctx, SAT_8 - ctx.now.getTime()))).toEqual({ substep: "departed", outcome: "done" });
  });
  it("함께 앉기는 같은 줄 옆자리, 아니면 줄이 다르다", async () => {
    const together = (await booked({}, params({ together: true }))).placed.info?.[1]?.value.text ?? "";
    const apart = (await booked({}, params({ together: false }))).placed.info?.[1]?.value.text ?? "";
    expect(together).toMatch(/^\d호차 (\d+)A, \1B$/);
    expect(apart).not.toMatch(/^\d호차 (\d+)A, \1B$/);
  });
  it("같은 errandRef place는 멱등 (상태 한 줄), 증거가 다르면 PRICE_CHANGED", async () => {
    const { mock, ctx, q, placed } = await booked();
    const again = await transportMock.place("e1", q, makePaid("e1", q), at(ctx, 1000));
    expect(again.externalRef).toBe(placed.externalRef);
    expect(mock.states.size).toBe(1);
    await expect(transportMock.place("e2", q, { ...makePaid("e2", q), amountAokrw: 1n }, ctx)).rejects.toMatchObject({ code: "PRICE_CHANGED" });
  });
  it("출발 전 취소는 환불, 두 번 불러도 환불 한 번, 취소 뒤 상태는 비어 있다", async () => {
    const { mock, ctx } = await booked();
    expect(await transportMock.cancel!("e1", ctx)).toEqual({ cancelled: true, refundable: true });
    expect(await transportMock.cancel!("e1", at(ctx, 1000))).toEqual({ cancelled: true, refundable: true });
    expect(mock.refunds).toEqual([{ serviceId: "transport-mock", errandRef: "e1" }]);
    expect(await transportMock.status!("e1", ctx)).toEqual({});
  });
  it("출발 뒤 취소는 already_done, 환불 없음, 없는 예매는 NOT_FOUND", async () => {
    const { mock, ctx } = await booked();
    expect(await transportMock.cancel!("e1", at(ctx, SAT_8 - ctx.now.getTime()))).toEqual({ cancelled: false, reason: "already_done" });
    expect(mock.refunds).toHaveLength(0);
    await expect(transportMock.cancel!("nope", ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("transport-mock 접수는 견적이 묶은 것만 쓴다 (M1)", () => {
  it("견적 뒤 스위치를 꺼도, lookup이 없어도 place는 된다 (시간표를 다시 찾지 않는다)", async () => {
    const { mock, ctx } = setup();
    const q = await transportMock.quote(TRAIN_REF, params(), ctx);
    mock.setSwitches("transport-mock", { enabled: false });
    const { lookup: _omit, ...noLookup } = ctx;
    const placed = await transportMock.place("e1", q, makePaid("e1", q), noLookup);
    expect(placed).toMatchObject({ substep: "ticketed", nextStepAtMs: SAT_8 });
    expect(placed.info?.[0]?.value.text).toContain("서울 08:00 출발, 부산 10:40 도착");
  });
  it("다른 quoteHash로 같은 errandRef place가 오면 PRICE_CHANGED", async () => {
    const { ctx } = setup();
    const q = await transportMock.quote(TRAIN_REF, params(), ctx);
    await transportMock.place("e1", q, makePaid("e1", q), ctx);
    const other = await transportMock.quote(TRAIN_REF, params({ seatCount: 1 }), ctx);
    await expect(transportMock.place("e1", other, makePaid("e1", other), ctx)).rejects.toMatchObject({ code: "PRICE_CHANGED" });
  });
  it("돈이 나간 뒤 offerRef를 못 읽어도 상태를 남겨 취소(환불)된다", async () => {
    const { mock, ctx } = setup();
    const q = await transportMock.quote(TRAIN_REF, params(), ctx);
    // 서버가 다른 모양의 offerRef를 가진 견적을 넘긴 경우: 해시는 맞지만 형식을 못 읽는다
    const odd = buildQuote({ serviceId: "transport-mock", offerRef: "m:???", lines: q.lines, expiresAtMs: q.expiresAtMs });
    const placed = await transportMock.place("e1", odd, makePaid("e1", odd), ctx);
    expect(placed.externalRef).toMatch(/^TM-/);
    expect(await transportMock.cancel!("e1", ctx)).toEqual({ cancelled: true, refundable: true });
    expect(mock.refunds).toHaveLength(1);
  });
  it("저장소가 실패하면 ConnectorError만 던진다", async () => {
    const { mock, ctx } = setup();
    const q = await transportMock.quote(TRAIN_REF, params(), ctx);
    mock.state.put = () => Promise.reject(new Error("db down"));
    await expect(transportMock.place("e1", q, makePaid("e1", q), ctx)).rejects.toBeInstanceOf(ConnectorError);
  });
});
