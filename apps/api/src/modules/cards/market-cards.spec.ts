import { describe, expect, it } from "vitest";
import { ConfirmCardSchema } from "@yongi/shared";
import type { ErrandRecord } from "./errand-record";
import { buildDealDoneCard } from "./market-cards";

const errand = { id: "e1", kind: "sell" } as unknown as ErrandRecord;
const base = { dealId: "d1", title: "에어팟 프로", priceAokrw: 85_000n * 10n ** 18n };

describe("buildDealDoneCard", () => {
  it("판매자 카드: 줄, 영수증, dealId, 별점 물음 (받침 없는 이름은 와)", () => {
    const card = buildDealDoneCard(errand, { ...base, side: "seller", peerName: "별용이", receiptUrl: "https://explorer.test/tx/0x1" });
    expect(ConfirmCardSchema.parse(card)).toEqual(card);
    expect(card.action).toBe("none");
    expect(card.say).toBe("85,000원 들어왔어용!");
    expect(card.lines.map((l) => l.label)).toEqual(["판 물건", "받은 돈", "산 사람"]);
    expect(card.market).toEqual({ dealId: "d1", receiptUrl: "https://explorer.test/tx/0x1", rateFor: "별용이와 거래는 어땠어요?" });
  });

  it("구매자 카드: 같은 모양에 줄 글만 바뀌고, 받침 있는 이름은 과", () => {
    const card = buildDealDoneCard(errand, { ...base, side: "buyer", peerName: "달곰" });
    expect(card.lines.map((l) => l.label)).toEqual(["산 물건", "낸 돈", "판 사람"]);
    expect(card.market?.rateFor).toBe("달곰과 거래는 어땠어요?");
    expect(card.market?.dealId).toBe("d1");
    expect(card.market?.receiptUrl).toBeUndefined();
  });
});
