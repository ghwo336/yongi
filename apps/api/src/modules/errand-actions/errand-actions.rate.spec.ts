import { Module } from "@nestjs/common";
import { API_ROUTES, AppError } from "@yongi/shared";
import type { Address } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { ErrandActionsController } from "./errand-actions.controller";
import { ErrandActionsService } from "./errand-actions.service";

const W = ("0x" + "00".repeat(19) + "e5") as Address;

describe("POST /errands/:id/rate", () => {
  let app: TestApp;
  const seen: unknown[][] = [];
  beforeAll(async () => {
    const svc = { rate: async (...a: unknown[]) => { seen.push(a); if (a[1] === "bad") throw new AppError("VALIDATION", "끝난 주문만"); } };
    @Module({ controllers: [ErrandActionsController], providers: [{ provide: ErrandActionsService, useValue: svc }] })
    class TestModule {}
    app = await startApp({ imports: [TestModule, fakeSessionModule({ tok: authUser("u1", W) })] });
  });
  afterAll(async () => {
    await app.close();
  });
  const route = API_ROUTES.errandsRate;

  it("세션이 없으면 401", async () => {
    expect((await app.call(route.method, "/errands/e1/rate", { body: { face: 3 } })).status).toBe(401);
  });
  it("얼굴 1, 2, 3만 받고 204. 서비스에 사용자, 심부름, 얼굴을 넘긴다", async () => {
    expect((await app.call(route.method, "/errands/e1/rate", { token: "tok", body: { face: 2 } })).status).toBe(204);
    expect(seen).toEqual([["u1", "e1", 2]]);
    for (const face of [0, 4, "3"]) expect((await app.call(route.method, "/errands/e1/rate", { token: "tok", body: { face } })).status).toBe(400);
    expect((await app.call(route.method, "/errands/e1/rate", { token: "tok", body: {} })).status).toBe(400);
    expect(seen).toHaveLength(1);
  });
  it("서비스가 거절하면 그 코드로 답한다", async () => {
    const res = await app.call(route.method, "/errands/bad/rate", { token: "tok", body: { face: 1 } });
    expect(res.status).toBe(400);
  });
});
