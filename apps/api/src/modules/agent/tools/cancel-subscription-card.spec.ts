import { describe, expect, it } from "vitest";
import { cancelSubscriptionCardTool } from "./cancel-subscription-card.tool";
import type { ToolDeps } from "./tool";

const ID1 = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";
const ctx = { userId: "u1", nowMs: 0, userTexts: [] as string[] };

function deps(subs: Array<{ id: string; label: string; status: "active" | "ended" }>) {
  const prepared: string[] = [];
  const subscriptions = {
    list: async () => subs.map((s) => ({ ...s, serviceId: "subscription-mock", nextAtMs: null, remaining: null })),
    cancelPrepare: async (_u: string, id: string) => (prepared.push(id), { card: { errandId: "e1", action: "cancel", variant: "pay", say: "정말 그만둘까용?", lines: [], notes: [], consentToken: "tok" } }),
    cancel: async () => {
      throw new Error("도구는 그만두지 않는다");
    },
  };
  return { deps: { subscriptions } as unknown as ToolDeps, prepared };
}

describe("cancel_subscription_card (카드만, 그만두지 않는다)", () => {
  it("구독이 하나면 생략해도 카드를 띄운다", async () => {
    const d = deps([{ id: ID1, label: "커피", status: "active" }]);
    const out = await cancelSubscriptionCardTool(d.deps).run({}, ctx);
    expect(out.card?.action).toBe("cancel");
    expect(d.prepared).toEqual([ID1]);
  });

  it("여럿이면 고르라고 후보를 돌려주고 카드는 없다. 고르면 그 구독만", async () => {
    const d = deps([{ id: ID1, label: "커피", status: "active" }, { id: ID2, label: "우유", status: "active" }]);
    const ask = await cancelSubscriptionCardTool(d.deps).run({}, ctx);
    expect(ask.card).toBeUndefined();
    expect(ask.result).toMatchObject({ error: "CHOOSE_ONE", candidates: [{ id: ID1, label: "커피" }, { id: ID2, label: "우유" }] });
    const picked = await cancelSubscriptionCardTool(d.deps).run({ subscriptionId: ID2 }, ctx);
    expect(picked.card).toBeDefined();
    expect(d.prepared).toEqual([ID2]);
  });

  it("남의 구독이나 지어낸 id, 이미 그만둔 구독은 카드가 없다", async () => {
    const d = deps([{ id: ID1, label: "커피", status: "ended" }]);
    expect((await cancelSubscriptionCardTool(d.deps).run({}, ctx)).result).toMatchObject({ error: "NO_SUBSCRIPTION" });
    const d2 = deps([{ id: ID1, label: "커피", status: "active" }]);
    const out = await cancelSubscriptionCardTool(d2.deps).run({ subscriptionId: ID2 }, ctx);
    expect(out.card).toBeUndefined();
    expect(d2.prepared).toEqual([]);
  });
});
