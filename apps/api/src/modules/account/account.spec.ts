import { describe, expect, it, vi } from "vitest";
import { AccountService } from "./account.service";

function make(running: boolean, openDeal: boolean) {
  const errands = { hasRunning: vi.fn(async () => running) };
  const market = { hasOpenDeal: vi.fn(async () => openDeal) };
  const svc = new AccountService({} as never, errands as never, {} as never, {} as never, {} as never, market as never);
  return { svc, errands, market };
}

describe("account 지우기 전 검사 (가짜 errands, market)", () => {
  it("진행 중 심부름이 있으면 ACCOUNT_HAS_RUNNING_ERRAND", async () => {
    const { svc } = make(true, false);
    await expect(svc.assertDeletable("u1")).rejects.toMatchObject({ code: "ACCOUNT_HAS_RUNNING_ERRAND" });
  });
  it("진행 중 중고 거래가 있으면 같은 코드로 막는다", async () => {
    const { svc, market } = make(false, true);
    await expect(svc.assertDeletable("u1")).rejects.toMatchObject({ code: "ACCOUNT_HAS_RUNNING_ERRAND" });
    expect(market.hasOpenDeal).toHaveBeenCalledWith("u1");
  });
  it("둘 다 없으면 통과", async () => {
    const { svc } = make(false, false);
    await expect(svc.assertDeletable("u1")).resolves.toBeUndefined();
  });
});
