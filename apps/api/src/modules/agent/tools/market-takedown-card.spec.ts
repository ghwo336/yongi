import { describe, expect, it } from "vitest";
import { marketTakedownCardTool } from "./market-takedown-card.tool";
import type { ToolDeps } from "./tool";

const E1 = "11111111-1111-4111-8111-111111111111";
const ctx = { userId: "u1", nowMs: 0, userTexts: [] as string[] };
const card = { errandId: E1, action: "none", variant: "result", say: "에어팟 프로를 내릴까용?", lines: [], notes: [] };

function deps(answer: unknown) {
  const asked: Array<[string, string | undefined]> = [];
  const market = {
    takedownCard: async (userId: string, errandId?: string) => (asked.push([userId, errandId]), answer),
    withdrawListing: async () => {
      throw new Error("도구는 내리지 않는다");
    },
    withdrawWant: async () => {
      throw new Error("도구는 내리지 않는다");
    },
  };
  return { deps: { market } as unknown as ToolDeps, asked };
}

describe("market_takedown_card (카드만, 내리지 않는다, DR-112)", () => {
  it("카드를 돌려줄 뿐 아무것도 내리지 않는다. 사용자는 이 차례의 사용자다", async () => {
    const d = deps({ card, title: "에어팟 프로" });
    const out = await marketTakedownCardTool(d.deps).run({}, ctx);
    expect(out.card).toEqual(card);
    expect(out.result).toMatchObject({ ok: true });
    expect(d.asked).toEqual([["u1", undefined]]);
  });

  it("여럿이면 후보, 없으면 알림, 카드는 없다", async () => {
    const many = await marketTakedownCardTool(deps({ error: "CHOOSE_ONE", candidates: [{ errandId: E1, title: "에어팟 프로" }] }).deps).run({}, ctx);
    expect(many.card).toBeUndefined();
    expect(many.result).toMatchObject({ error: "CHOOSE_ONE", candidates: [{ errandId: E1 }] });
    expect((await marketTakedownCardTool(deps({ error: "NONE" }).deps).run({ errandId: E1 }, ctx)).result).toMatchObject({ error: "NONE" });
  });

  it("돈이 맡겨진 거래면 LOCKED: 판매자는 못 만났어, 구매자는 못 받았어를 알려 준다", async () => {
    const seller = await marketTakedownCardTool(deps({ error: "LOCKED", side: "seller", phase: "funded" }).deps).run({}, ctx);
    expect(seller.card).toBeUndefined();
    expect(seller.result).toMatchObject({ error: "LOCKED", message: expect.stringContaining("못 만났어") });
    const buyer = await marketTakedownCardTool(deps({ error: "LOCKED", side: "buyer", phase: "funded" }).deps).run({}, ctx);
    expect(buyer.result).toMatchObject({ error: "LOCKED", message: expect.stringContaining("못 받았어") });
  });

  it("건넨 뒤와 판정 중은 못 만났어, 못 받았어를 안내하지 않는다", async () => {
    const handed = (await marketTakedownCardTool(deps({ error: "LOCKED", side: "seller", phase: "handed" }).deps).run({}, ctx)).result as { message: string };
    expect(handed.message).toContain("3일 뒤 정산");
    const received = (await marketTakedownCardTool(deps({ error: "LOCKED", side: "buyer", phase: "handed" }).deps).run({}, ctx)).result as { message: string };
    expect(received.message).toContain("정산");
    const checking = (await marketTakedownCardTool(deps({ error: "LOCKED", side: "buyer", phase: "checking" }).deps).run({}, ctx)).result as { message: string };
    expect(checking.message).toContain("결과를 기다리");
    for (const m of [handed.message, received.message, checking.message]) expect(m).not.toMatch(/못 만났어|못 받았어/);
  });

  it("돈을 맡기기 전이면 못 만났어, 못 받았어가 아니라 안 팔래, 안 살래나 기한으로 끝난다고 알려 준다", async () => {
    const sellerTurn = (await marketTakedownCardTool(deps({ error: "LOCKED", side: "seller", phase: "agreed", myTurn: true }).deps).run({}, ctx)).result as { message: string };
    expect(sellerTurn.message).toContain("안 팔래");
    const buyerWaits = (await marketTakedownCardTool(deps({ error: "LOCKED", side: "buyer", phase: "agreed", myTurn: false }).deps).run({}, ctx)).result as { message: string };
    expect(buyerWaits.message).toContain("판매자가 \"안 팔래\"");
    expect(buyerWaits.message).toContain("기한");
    const buyerTurn = (await marketTakedownCardTool(deps({ error: "LOCKED", side: "buyer", phase: "agreed", myTurn: true }).deps).run({}, ctx)).result as { message: string };
    expect(buyerTurn.message).toContain("안 살래");
    for (const m of [sellerTurn.message, buyerWaits.message, buyerTurn.message]) {
      expect(m).not.toMatch(/못 만났어|못 받았어|맡겨져 있/);
      expect(m).toContain("아직 맡겨지지 않았다");
    }
  });
});
