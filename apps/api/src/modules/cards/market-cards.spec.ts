import { describe, expect, it } from "vitest";
import { ConfirmCardSchema } from "@yongi/shared";
import type { ErrandRecord } from "./errand-record";
import { buildDealDoneCard, buildTakedownCard, foldTalkEnded, slotsLabelOf } from "./market-cards";

const errand = { id: "e1", kind: "sell" } as unknown as ErrandRecord;
const base = { itemKey: "l1", dealId: "d1", title: "에어팟 프로", priceAokrw: 85_000n * 10n ** 18n };

describe("buildDealDoneCard", () => {
  it("판매자 카드: 줄, 영수증, dealId, 별점 물음 (받침 없는 이름은 와)", () => {
    const card = buildDealDoneCard(errand, { ...base, side: "seller", peerName: "별용이", receiptUrl: "https://explorer.test/tx/0x1" });
    expect(ConfirmCardSchema.parse(card)).toEqual(card);
    expect(card.action).toBe("none");
    expect(card.title).toBe("에어팟 프로"); // 접힌 줄 제목 (market.title은 카드에 제목 줄을 그리므로 쓰지 않는다)
    expect(card.fold).toEqual({ status: "팔았어요 · 85,000원", tone: "good", deal: true });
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

describe("slotsLabelOf", () => {
  it("저장된 ISO 시간을 카드 줄 글로 바꾼다 (날것 ISO가 카드에 나가지 않게)", () => {
    expect(slotsLabelOf(["2026-12-10T20:00:00+09:00"])).toBe("12월 10일(목) 오후 8:00");
    expect(slotsLabelOf(["2026-12-10T20:00:00+09:00", "2026-12-11T12:30:00+09:00"])).toBe("12월 10일(목) 오후 8:00, 12월 11일(금) 오후 12:30");
  });
  it("읽지 못한 값은 그대로 둔다", () => {
    expect(slotsLabelOf(["평일 저녁"])).toBe("평일 저녁");
  });
});

describe("내리기 (DR-112)", () => {
  it("상대 줄 접힘 글: 매물이 내려갔어요, 구하기를 그만뒀어요", () => {
    expect(foldTalkEnded("꽃용이", "listingWithdrawn").status).toBe("꽃용이와 이야기 끝 · 매물이 내려갔어요");
    expect(foldTalkEnded("별용이", "wantWithdrawn").status).toBe("별용이와 이야기 끝 · 구하기를 그만뒀어요");
  });

  it("내리기 카드는 스키마를 지나고 확인 토큰이 없다 (돈 없음, 앱이 세션으로 내린다). 흥정 중이 아니면 메모가 없다", () => {
    const card = buildTakedownCard(errand, { side: "seller", listingId: "l1", title: "에어팟 프로", days: 2, priceAokrw: 95_000n * 10n ** 18n });
    expect(ConfirmCardSchema.parse(card)).toEqual(card);
    expect(card).toMatchObject({ say: "에어팟 프로를 내릴까용?", offer: { sub: "올린 지 2일 · 95,000원", icon: "tag" }, notes: [], itemKey: "l1" });
    expect(card.consentToken).toBeUndefined();
    const want = buildTakedownCard(errand, { side: "buyer", wantId: "w1", title: "에어팟 프로", days: 1, priceAokrw: 300_000n * 10n ** 18n, hagglingWith: "꽃용이" });
    expect(want).toMatchObject({ say: "에어팟 프로 구하기를 그만둘까용?", offer: { sub: "올린 지 1일 · 300,000원까지", icon: "search" }, notes: [{ text: "꽃용이와 흥정 중이에요. 내리면 흥정도 접혀요." }], itemKey: "w1" });
  });
});
