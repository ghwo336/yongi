import { Module } from "@nestjs/common";
import { API_ROUTES } from "@yongi/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { CallsService } from "../calls/calls.service";
import { MarketService } from "../market/market.service";
import { DEFAULT_SWITCHES, MocksService } from "../mocks/mocks.service";
import { AdminController } from "./admin.controller";
import { AdminRepository } from "./admin.repository";
import { AdminService } from "./admin.service";

describe("POST /admin/mocks/:serviceId", () => {
  let app: TestApp;
  const calls: unknown[][] = [];
  const audits: Array<{ actor: string; action: string; target: string; detailJson: unknown }> = [];
  beforeAll(async () => {
    @Module({
      controllers: [AdminController],
      providers: [
        AdminService,
        { provide: CallsService, useValue: {} },
        { provide: MarketService, useValue: {} },
        { provide: MocksService, useValue: { setSwitches: async (id: string, patch: object) => (calls.push([id, patch]), { ...DEFAULT_SWITCHES, ...patch }) } },
        { provide: AdminRepository, useValue: { insertAudit: async (row: (typeof audits)[number]) => void audits.push(row) } },
      ],
    })
    class TestModule {}
    app = await startApp({ imports: [TestModule] });
  });
  afterAll(async () => {
    await app.close();
  });
  beforeEach(() => {
    calls.length = 0;
    audits.length = 0;
  });
  const admin = { authorization: "Bearer test-admin-key" };

  it("운영자 키가 없으면 거절한다", async () => {
    const res = await app.call("POST", "/admin/mocks/order-mock", { body: { enabled: false } });
    expect([401, 403]).toContain(res.status);
    expect(calls).toEqual([]);
  });

  it("일부 칸만 바꾸고 바뀐 스위치를 돌려주며 audit_log에 남긴다", async () => {
    const res = await callRoute(app, API_ROUTES.adminMocks, { params: { serviceId: "order-mock" }, headers: admin, body: { rejectRate: 0.5 } });
    expect(res.status).toBe(200);
    expect(res.data.switches).toEqual({ ...DEFAULT_SWITCHES, rejectRate: 0.5 });
    expect(calls).toEqual([["order-mock", { rejectRate: 0.5 }]]);
    expect(audits).toMatchObject([{ actor: "admin", action: "mock.switches", target: "order-mock", detailJson: { rejectRate: 0.5 } }]);
  });

  it("-mock 넷이 아닌 서비스와 범위 밖 값은 거절한다", async () => {
    expect((await app.call("POST", "/admin/mocks/google-calendar", { headers: admin, body: {} })).status).toBe(400);
    expect((await app.call("POST", "/admin/mocks/order-mock", { headers: admin, body: { rejectRate: 2 } })).status).toBe(400);
    expect(calls).toEqual([]);
  });
});
