import { Module } from "@nestjs/common";
import { API_ROUTES, AppError } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { CallsService } from "../calls/calls.service";
import { MarketService } from "../market/market.service";
import { MocksService } from "../mocks/mocks.service";
import { AdminController } from "./admin.controller";
import { AdminRepository } from "./admin.repository";
import { AdminService } from "./admin.service";

describe("POST /admin/market/deals/:id/resolve", () => {
  let app: TestApp;
  const resolved: unknown[][] = [];
  const opened: string[] = [];
  let failNext = false;
  const audits: Array<{ actor: string; action: string; target: string; detailJson: unknown }> = [];

  beforeAll(async () => {
    @Module({
      controllers: [AdminController],
      providers: [
        AdminService,
        { provide: CallsService, useValue: {} },
        { provide: MocksService, useValue: {} },
        { provide: MarketService, useValue: { forceOpen: async (id: string) => void opened.push(id), resolve: async (...a: unknown[]) => { if (failNext) { failNext = false; throw new AppError("VALIDATION", "이의가 걸린 거래만 판정한다"); } resolved.push(a); } } },
        { provide: AdminRepository, useValue: { insertAudit: async (row: (typeof audits)[number]) => void audits.push(row) } },
      ],
    })
    class TestAdminModule {}
    app = await startApp({ imports: [TestAdminModule] });
  });
  afterAll(async () => {
    await app.close();
  });

  const route = API_ROUTES.adminMarketResolve;
  const admin = { authorization: "Bearer test-admin-key" };

  it("운영자 키가 없으면 거절한다 (사용자 세션으로는 못 부른다)", async () => {
    const res = await app.call(route.method, "/admin/market/deals/d1/resolve", { body: { toSeller: true, note: "x" } });
    expect([401, 403]).toContain(res.status);
    expect(resolved).toHaveLength(0);
  });

  it("방향과 사유로 판정하고 audit_log에 남긴다 (금액 칸이 없다)", async () => {
    const res = await app.call(route.method, "/admin/market/deals/d1/resolve", { headers: admin, body: { toSeller: false, note: "사진과 달라서 환불" } });
    expect(res.status).toBe(204);
    expect(resolved).toEqual([["d1", false, "admin"]]);
    expect(audits.map((a) => a.action)).toEqual(["market.resolve.attempt", "market.resolve"]);
    expect(audits[1]).toMatchObject({ actor: "admin", action: "market.resolve", target: "d1", detailJson: { toSeller: false, note: "사진과 달라서 환불" } });
  });

  it("판정이 실패해도 시도와 실패가 audit_log에 남는다 (오류 코드와 함께, 판정 사유는 그대로)", async () => {
    const before = audits.length;
    failNext = true;
    const res = await app.call(route.method, "/admin/market/deals/d3/resolve", { headers: admin, body: { toSeller: true, note: "정산" } });
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(audits.slice(before).map((a) => [a.action, a.target])).toEqual([["market.resolve.attempt", "d3"], ["market.resolve.failed", "d3"]]);
    expect(audits.at(-1)?.detailJson).toMatchObject({ toSeller: true, note: "정산", code: "VALIDATION" });
  });

  it("사유가 없거나 방향이 없으면 400, 판정 호출은 늘지 않는다", async () => {
    const before = resolved.length;
    expect((await app.call(route.method, "/admin/market/deals/d1/resolve", { headers: admin, body: { toSeller: true } })).status).toBe(400);
    expect((await app.call(route.method, "/admin/market/deals/d1/resolve", { headers: admin, body: { note: "x" } })).status).toBe(400);
    expect(resolved).toHaveLength(before);
  });

  it("금액을 실어 보내도 서비스에는 방향과 사유만 간다 (판정은 금액을 정하지 못한다)", async () => {
    const before = resolved.length;
    const res = await app.call(route.method, "/admin/market/deals/d2/resolve", { headers: admin, body: { toSeller: true, note: "x", amount: "1", to: "0x1" } });
    expect(res.status).toBe(204);
    expect(resolved.slice(before)).toEqual([["d2", true, "admin"]]);
  });

  it("force-open: 운영자 키 필요, 시도와 성공이 audit_log에 남는다", async () => {
    const noKey = await app.call("POST", "/admin/market/deals/d9/force-open", { body: { note: "x" } });
    expect([401, 403]).toContain(noKey.status);
    audits.length = 0;
    const res = await app.call("POST", "/admin/market/deals/d9/force-open", { headers: admin, body: { note: "체인에 없음 확인" } });
    expect(res.status).toBe(204);
    expect(opened).toEqual(["d9"]);
    expect(audits.map((a) => a.action)).toEqual(["market.force_open.attempt", "market.force_open"]);
  });
});
