import { Module } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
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
  const audits: Array<{ actor: string; action: string; target: string; detailJson: unknown }> = [];

  beforeAll(async () => {
    @Module({
      controllers: [AdminController],
      providers: [
        AdminService,
        { provide: CallsService, useValue: {} },
        { provide: MocksService, useValue: {} },
        { provide: MarketService, useValue: { resolve: async (...a: unknown[]) => void resolved.push(a) } },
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
    expect(audits).toHaveLength(1);
    expect(audits[0]).toMatchObject({ actor: "admin", action: "market.resolve", target: "d1", detailJson: { toSeller: false, note: "사진과 달라서 환불" } });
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
});
