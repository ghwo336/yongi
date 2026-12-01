import { describe, expect, it } from "vitest";
import { onchainServiceId, wonToAokrw } from "@yongi/shared";
import { at, createMemoryMockPort, makeCtx, makePaid } from "../core/testing";
import type { MemoryMockPort } from "../core/testing";
import { SUBSCRIPTION_QUOTE_TTL_MS, subscriptionMock } from "./index";

const won = wonToAokrw;
const round = (n: number) => ({ kind: "subscription_charge" as const, subscriptionId: "sub-1", round: n });

function setup(patch: Parameters<MemoryMockPort["setSwitches"]>[1] = {}) {
  const mock = createMemoryMockPort();
  mock.setSwitches("subscription-mock", patch);
  return { mock, ctx: makeCtx({ mock }) };
}

describe("subscription-mock 찾기", () => {
  it("아메리카노 하나, 4,500원과 매주 월요일, LLM 칸", async () => {
    const { ctx } = setup();
    const found = await subscriptionMock.search({ kind: "subscription_charge", query: "아메리카노", constraints: {} }, ctx);
    expect(found).toHaveLength(1);
    expect(found[0]?.priceAokrw).toBe(won(4500n));
    expect(Object.keys(found[0]?.fields ?? {}).sort()).toEqual(["price", "productName", "schedule"]);
    expect(await subscriptionMock.search({ kind: "subscription_charge", query: "라떼", constraints: {} }, ctx)).toEqual([]);
    expect(await subscriptionMock.search({ kind: "order", constraints: {} }, ctx)).toEqual([]);
    expect(await subscriptionMock.search({ kind: "subscription_charge", constraints: { maxAmountAokrw: won(1000n) } }, ctx)).toEqual([]);
  });
  it("getOffer와 NOT_FOUND", async () => {
    const { ctx } = setup();
    expect((await subscriptionMock.getOffer("americano", ctx)).title.text).toBe("아메리카노");
    await expect(subscriptionMock.getOffer("nope", ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("subscription-mock 회차 견적", () => {
  it("회차마다 새 견적과 다른 해시, 금액은 bigint 4,500원", async () => {
    const { ctx } = setup();
    const q1 = await subscriptionMock.quote("americano", round(1), ctx);
    const q2 = await subscriptionMock.quote("americano", round(2), ctx);
    expect(q1.amountAokrw).toBe(won(4500n));
    expect(typeof q1.amountAokrw).toBe("bigint");
    expect(q1.quoteHash).not.toBe(q2.quoteHash);
    expect(q1.expiresAtMs).toBe(ctx.now.getTime() + SUBSCRIPTION_QUOTE_TTL_MS);
  });
  it("같은 입력과 시각이면 같은 해시", async () => {
    const { ctx } = setup();
    expect((await subscriptionMock.quote("americano", round(1), ctx)).quoteHash).toBe((await subscriptionMock.quote("americano", round(1), ctx)).quoteHash);
  });
  it("가격 바뀜 스위치: 가격이 오르고 해시가 바뀐다 (QUOTE_CHANGED 데모)", async () => {
    const { mock, ctx } = setup();
    const before = await subscriptionMock.quote("americano", round(1), ctx);
    mock.setSwitches("subscription-mock", { priceChanged: true });
    const after = await subscriptionMock.quote("americano", round(1), ctx);
    expect(after.amountAokrw).toBe(won(4950n));
    expect(after.quoteHash).not.toBe(before.quoteHash);
  });
  it("서비스 종료(꺼짐)는 UNAVAILABLE, 잘못된 회차와 상품은 NOT_FOUND", async () => {
    const { mock, ctx } = setup();
    await expect(subscriptionMock.quote("americano", round(0), ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(subscriptionMock.quote("americano", round(1.5), ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(subscriptionMock.quote("nope", round(1), ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
    mock.setSwitches("subscription-mock", { enabled: false });
    await expect(subscriptionMock.quote("americano", round(1), ctx)).rejects.toMatchObject({ code: "UNAVAILABLE" });
  });
  it("체인 서비스 id, 취소 기능 없음", () => {
    expect(subscriptionMock.onchainServiceId).toBe(onchainServiceId("subscription-mock"));
    expect(subscriptionMock.cancel).toBeUndefined();
  });
});

describe("subscription-mock 회차 접수", () => {
  it("place는 externalRef와 바로 done, 같은 errandRef는 같은 결과 (상태 한 줄)", async () => {
    const { mock, ctx } = setup();
    const q = await subscriptionMock.quote("americano", round(1), ctx);
    const first = await subscriptionMock.place("e1", q, makePaid("e1", q), ctx);
    expect(first.outcome).toBe("done");
    expect(first.substep).toBeUndefined();
    const again = await subscriptionMock.place("e1", q, makePaid("e1", q), at(ctx, 1000));
    expect(again.externalRef).toBe(first.externalRef);
    expect(mock.states.size).toBe(1);
    const q2 = await subscriptionMock.quote("americano", round(2), ctx);
    expect((await subscriptionMock.place("e2", q2, makePaid("e2", q2), ctx)).externalRef).not.toBe(first.externalRef);
  });
  it("결제 증거가 견적과 다르면 PRICE_CHANGED, 접수 없음", async () => {
    const { mock, ctx } = setup();
    const q = await subscriptionMock.quote("americano", round(1), ctx);
    await expect(subscriptionMock.place("e1", q, { ...makePaid("e1", q), quoteHash: `0x${"00".repeat(32)}` }, ctx)).rejects.toMatchObject({ code: "PRICE_CHANGED" });
    expect(mock.states.size).toBe(0);
  });
});

describe("subscription-mock 꺼짐 뒤 접수, 구독 id (M1, minor 5)", () => {
  it("견적 뒤 스위치를 꺼도 place는 된다", async () => {
    const { mock, ctx } = setup();
    const q = await subscriptionMock.quote("americano", round(1), ctx);
    mock.setSwitches("subscription-mock", { enabled: false });
    expect((await subscriptionMock.place("e1", q, makePaid("e1", q), ctx)).outcome).toBe("done");
    const other = await subscriptionMock.quote("americano", round(2), { ...ctx, mock: (() => { const m = createMemoryMockPort(); return m; })() });
    await expect(subscriptionMock.place("e1", other, makePaid("e1", other), ctx)).rejects.toMatchObject({ code: "PRICE_CHANGED" });
  });
  it("줄 이름에는 구독 id가 없고 offerRef에 묶인다", async () => {
    const { ctx } = setup();
    const q = await subscriptionMock.quote("americano", round(1), ctx);
    expect(q.lines[0]?.label).toBe("아메리카노 1회차");
    expect(q.offerRef).toBe("americano@sub-1");
    const q2 = await subscriptionMock.quote("americano", { ...round(1), subscriptionId: "sub-2" }, ctx);
    expect(q2.quoteHash).not.toBe(q.quoteHash);
  });
});
