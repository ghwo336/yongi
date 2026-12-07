import { describe, expect, it } from "vitest";
import { onchainServiceId, wonToAokrw } from "@yongi/shared";
import { ConnectorError } from "../core/errors";
import { at, createMemoryMockPort, makeCtx, makePaid } from "../core/testing";
import type { MemoryMockPort } from "../core/testing";
import type { QuoteParams } from "../core/types";
import { ORDER_CANCEL_WINDOW_MS, orderMock } from "./index";

const won = wonToAokrw;
const params: QuoteParams = { kind: "order", qty: 2, optionIds: ["eomuk"] };

function setup(patch: Parameters<MemoryMockPort["setSwitches"]>[1] = {}) {
  const mock = createMemoryMockPort();
  mock.setSwitches("order-mock", patch);
  return { mock, ctx: makeCtx({ mock }) };
}

describe("order-mock 검색", () => {
  it("메뉴 이름으로 찾고 없으면 빈 목록", async () => {
    const { ctx } = setup();
    const found = await orderMock.search({ kind: "order", query: "김밥", constraints: {} }, ctx);
    expect(found.map((c) => c.offerRef)).toEqual(["gimbap"]);
    expect(found[0]?.priceAokrw).toBe(won(3500n));
    expect(found[0]?.fields["menuName"]).toEqual({ source: "order-mock", text: "김밥" });
    expect(await orderMock.search({ kind: "order", query: "없는메뉴", constraints: {} }, ctx)).toEqual([]);
    expect(await orderMock.search({ kind: "reservation", constraints: {} }, ctx)).toEqual([]);
  });
  it("최대 금액 조건과 limit", async () => {
    const { ctx } = setup();
    const cheap = await orderMock.search({ kind: "order", constraints: { maxAmountAokrw: won(3000n) } }, ctx);
    expect(cheap.map((c) => c.offerRef)).toEqual(["eomuk"]);
    expect(await orderMock.search({ kind: "order", constraints: {}, limit: 1 }, ctx)).toHaveLength(1);
  });
  it("recent가 있으면 지난 주문을 먼저 (늘 먹던 거)", async () => {
    const { ctx } = setup();
    const found = await orderMock.search(
      { kind: "order", constraints: {}, recent: [{ errandRef: "e0", serviceId: "order-mock", offerRef: "eomuk", title: "어묵", atMs: 1 }] },
      ctx,
    );
    expect(found.map((c) => c.offerRef)).toEqual(["eomuk"]);
  });
  it("getOffer: 옵션과 없는 메뉴 NOT_FOUND", async () => {
    const { ctx } = setup();
    const offer = await orderMock.getOffer("gimbap", ctx);
    expect(offer.options?.[0]?.priceAokrw).toBe(won(2500n));
    await expect(orderMock.getOffer("nope", ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("매진 비율 1이면 후보가 available false, 견적은 SOLD_OUT", async () => {
    const { ctx } = setup({ soldOutRate: 1 });
    const found = await orderMock.search({ kind: "order", constraints: {} }, ctx);
    expect(found.every((c) => !c.available)).toBe(true);
    await expect(orderMock.quote("gimbap", params, ctx)).rejects.toMatchObject({ code: "SOLD_OUT" });
  });
});

describe("order-mock 견적", () => {
  it("김밥 2줄과 어묵은 9,500원 (시안 값), bigint 합계", async () => {
    const { ctx } = setup();
    const q = await orderMock.quote("gimbap", params, ctx);
    expect(q.amountAokrw).toBe(won(9500n));
    expect(typeof q.amountAokrw).toBe("bigint");
    expect(q.lines.map((l) => [l.label, l.qty, l.amountAokrw])).toEqual([["김밥 2줄", 2, won(7000n)], ["어묵", 1, won(2500n)]]);
    expect(q.expiresAtMs).toBe(ctx.now.getTime() + 10 * 60 * 1000);
  });
  it("같은 입력과 시각이면 해시가 같고 만료나 내용이 다르면 다르다", async () => {
    const { ctx } = setup();
    const a = await orderMock.quote("gimbap", params, ctx);
    const b = await orderMock.quote("gimbap", params, ctx);
    expect(a.quoteHash).toBe(b.quoteHash);
    expect((await orderMock.quote("gimbap", { ...params, qty: 3 }, ctx)).quoteHash).not.toBe(a.quoteHash);
    expect((await orderMock.quote("gimbap", params, at(ctx, 1000))).quoteHash).not.toBe(a.quoteHash);
  });
  it("잘못된 입력은 NOT_FOUND, 수량 0, 소수, 없는 옵션", async () => {
    const { ctx } = setup();
    await expect(orderMock.quote("gimbap", { kind: "order", qty: 0, optionIds: [] }, ctx)).rejects.toBeInstanceOf(ConnectorError);
    await expect(orderMock.quote("gimbap", { kind: "order", qty: 1.5, optionIds: [] }, ctx)).rejects.toBeInstanceOf(ConnectorError);
    await expect(orderMock.quote("gimbap", { kind: "order", qty: 1, optionIds: ["x"] }, ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(orderMock.quote("gimbap", { kind: "train", seatClass: "a", seatCount: 1, together: false }, ctx)).rejects.toBeInstanceOf(ConnectorError);
  });
  it("가격 바뀜 스위치는 다음 견적 가격을 올린다 (해시도 바뀜)", async () => {
    const { mock, ctx } = setup();
    const before = await orderMock.quote("gimbap", params, ctx);
    mock.setSwitches("order-mock", { priceChanged: true });
    const after = await orderMock.quote("gimbap", params, ctx);
    expect(after.amountAokrw).toBeGreaterThan(before.amountAokrw);
    expect(after.quoteHash).not.toBe(before.quoteHash);
  });
  it("꺼짐 스위치는 UNAVAILABLE", async () => {
    const { ctx } = setup({ enabled: false });
    await expect(orderMock.quote("gimbap", params, ctx)).rejects.toMatchObject({ code: "UNAVAILABLE" });
    await expect(orderMock.search({ kind: "order", constraints: {} }, ctx)).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });
  it("ctx.mock이 없으면 UNAVAILABLE, 중단 신호도", async () => {
    const ctx = makeCtx();
    const { mock: _omit, ...rest } = ctx;
    await expect(orderMock.quote("gimbap", params, rest)).rejects.toMatchObject({ code: "UNAVAILABLE" });
    const controller = new AbortController();
    controller.abort();
    await expect(orderMock.quote("gimbap", params, { ...ctx, signal: controller.signal })).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });
  it("체인 서비스 id는 keccak(order-mock)", () => {
    expect(orderMock.onchainServiceId).toBe(onchainServiceId("order-mock"));
  });
});

describe("order-mock 접수와 진행", () => {
  it("place: 접수, 단계가 시간 따라 흐른다 (accepted, cooking, delivering, arrived+done)", async () => {
    const { ctx } = setup({ stepSec: 10 });
    const q = await orderMock.quote("gimbap", params, ctx);
    const placed = await orderMock.place("e1", q, makePaid("e1", q), ctx);
    expect(placed.substep).toBe("accepted");
    expect(placed.nextStepAtMs).toBe(ctx.now.getTime() + 10_000);
    expect((await orderMock.status!("e1", at(ctx, 10_000))).substep).toBe("cooking");
    expect((await orderMock.status!("e1", at(ctx, 20_000))).substep).toBe("delivering");
    expect(await orderMock.status!("e1", at(ctx, 30_000))).toEqual({ substep: "arrived", outcome: "done" });
  });
  it("같은 errandRef로 place를 다시 불러도 같은 주문 번호 (멱등, 상태 한 줄)", async () => {
    const { mock, ctx } = setup();
    const q = await orderMock.quote("gimbap", params, ctx);
    const first = await orderMock.place("e1", q, makePaid("e1", q), ctx);
    const again = await orderMock.place("e1", q, makePaid("e1", q), at(ctx, 5_000));
    expect(again.externalRef).toBe(first.externalRef);
    expect(mock.states.size).toBe(1);
  });
  it("결제 증거가 견적과 다르면 PRICE_CHANGED, 접수 없음", async () => {
    const { mock, ctx } = setup();
    const q = await orderMock.quote("gimbap", params, ctx);
    await expect(orderMock.place("e1", q, { ...makePaid("e1", q), amountAokrw: q.amountAokrw - 1n }, ctx)).rejects.toMatchObject({ code: "PRICE_CHANGED" });
    expect(mock.states.size).toBe(0);
  });
  it("가게 거절 스위치(비율 1): 첫 단계에 outcome rejected, 1분 뒤에도 취소와 환불", async () => {
    const { mock, ctx } = setup({ rejectRate: 1, stepSec: 10 });
    const q = await orderMock.quote("gimbap", params, ctx);
    await orderMock.place("e1", q, makePaid("e1", q), ctx);
    expect((await orderMock.status!("e1", ctx)).outcome).toBeUndefined();
    expect(await orderMock.status!("e1", at(ctx, 10_000))).toEqual({ outcome: "rejected" });
    expect(await orderMock.cancel!("e1", at(ctx, 5 * 60_000))).toEqual({ cancelled: true, refundable: true });
    expect(mock.refunds).toEqual([{ serviceId: "order-mock", errandRef: "e1" }]);
  });
});

describe("order-mock 취소", () => {
  it("접수 뒤 1분 안이면 취소와 환불, 두 번 불러도 환불은 한 번", async () => {
    const { mock, ctx } = setup();
    const q = await orderMock.quote("gimbap", params, ctx);
    await orderMock.place("e1", q, makePaid("e1", q), ctx);
    expect(await orderMock.cancel!("e1", at(ctx, ORDER_CANCEL_WINDOW_MS))).toEqual({ cancelled: true, refundable: true });
    expect(await orderMock.cancel!("e1", at(ctx, ORDER_CANCEL_WINDOW_MS + 5))).toEqual({ cancelled: true, refundable: true });
    expect(mock.refunds).toHaveLength(1);
    expect(await orderMock.status!("e1", ctx)).toEqual({});
  });
  it("1분을 넘으면 too_late, 환불 없음", async () => {
    const { mock, ctx } = setup({ stepSec: 600 });
    const q = await orderMock.quote("gimbap", params, ctx);
    await orderMock.place("e1", q, makePaid("e1", q), ctx);
    expect(await orderMock.cancel!("e1", at(ctx, ORDER_CANCEL_WINDOW_MS + 1))).toEqual({ cancelled: false, reason: "too_late" });
    expect(mock.refunds).toHaveLength(0);
  });
  it("도착 뒤엔 already_done, 없는 주문은 NOT_FOUND", async () => {
    const { ctx } = setup({ stepSec: 1 });
    const q = await orderMock.quote("gimbap", params, ctx);
    await orderMock.place("e1", q, makePaid("e1", q), ctx);
    expect(await orderMock.cancel!("e1", at(ctx, 10_000))).toEqual({ cancelled: false, reason: "already_done" });
    await expect(orderMock.cancel!("nope", ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(orderMock.status!("nope", ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("꺼져 있어도 진행 조회와 취소는 된다", async () => {
    const { mock, ctx } = setup();
    const q = await orderMock.quote("gimbap", params, ctx);
    await orderMock.place("e1", q, makePaid("e1", q), ctx);
    mock.setSwitches("order-mock", { enabled: false });
    expect((await orderMock.status!("e1", ctx)).substep).toBe("accepted");
    expect((await orderMock.cancel!("e1", ctx)).cancelled).toBe(true);
  });
});

describe("order-mock 꺼짐 뒤 접수 (M1)", () => {
  it("견적 뒤 스위치를 꺼도 place는 되고, 다른 quoteHash 반복은 PRICE_CHANGED", async () => {
    const { mock, ctx } = setup();
    const q = await orderMock.quote("gimbap", params, ctx);
    mock.setSwitches("order-mock", { enabled: false });
    const placed = await orderMock.place("e1", q, makePaid("e1", q), ctx);
    expect(placed.substep).toBe("accepted");
    mock.setSwitches("order-mock", { enabled: true });
    const other = await orderMock.quote("gimbap", { ...params, qty: 3 }, ctx);
    await expect(orderMock.place("e1", other, makePaid("e1", other), ctx)).rejects.toMatchObject({ code: "PRICE_CHANGED" });
  });
  it("저장소가 실패하면 ConnectorError만 던진다", async () => {
    const { mock, ctx } = setup();
    const q = await orderMock.quote("gimbap", params, ctx);
    mock.state.put = () => Promise.reject(new Error("db down"));
    await expect(orderMock.place("e1", q, makePaid("e1", q), ctx)).rejects.toBeInstanceOf(ConnectorError);
  });
});
