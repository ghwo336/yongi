import { EventEmitter2 } from "@nestjs/event-emitter";
import { API_ROUTES, AppError } from "@yongi/shared";
import type { Address } from "@yongi/shared";
import { describe, expect, it, vi } from "vitest";
import { Module } from "@nestjs/common";
import { callRoute, startApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { AccountController } from "./account.controller";
import { AccountService, JOB_ACCOUNT_PURGE } from "./account.service";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const W = ("0x" + "00".repeat(19) + "b7") as Address;
const STEP = { kind: "sign", sign: { mode: "request", requestId: "r1", title: "모두 멈추기", expiresAtMs: 1 }, summary: [] };

function make(opts: { running?: boolean; openDeal?: boolean; paused?: boolean; handlerFails?: boolean } = {}) {
  const calls: string[] = [];
  const perms = {
    buildPauseSign: vi.fn(async () => STEP),
    judgePause: vi.fn(async () => {
      if (opts.paused !== true) throw new AppError("POUCHI_TIMEOUT", "멈춤 안 보임");
    }),
  };
  const errands = { hasRunning: vi.fn(async () => opts.running === true) };
  const market = { hasOpenDeal: vi.fn(async () => opts.openDeal === true) };
  const auth = { revokeAll: vi.fn(async () => void calls.push("revoke")) };
  const users = { remove: vi.fn(async () => void calls.push("remove")) };
  const jobs = { register: vi.fn(), enqueue: vi.fn(async () => true) };
  const events = new EventEmitter2();
  events.on("account.deleted", async () => {
    calls.push("handler");
    if (opts.handlerFails === true) throw new Error("처리기 실패");
  });
  const svc = new AccountService(perms as never, errands as never, auth as never, users as never, jobs as never, market as never, events);
  return { svc, perms, errands, market, auth, users, jobs, calls };
}

describe("account 지우기 (가짜 perms, errands, market, auth, users, jobs)", () => {
  it("진행 중 심부름이나 진행 중 중고 거래가 있으면 prepare와 DELETE 모두 ACCOUNT_HAS_RUNNING_ERRAND (서명도, 세션 거둠도 없다)", async () => {
    for (const opts of [{ running: true }, { openDeal: true }]) {
      const { svc, perms, auth, jobs } = make({ ...opts, paused: true });
      await expect(svc.prepareDelete("u1")).rejects.toMatchObject({ code: "ACCOUNT_HAS_RUNNING_ERRAND", message: "아직 끝나지 않은 심부름이 있어요. 끝난 뒤에 지울 수 있어요." });
      await expect(svc.deleteAccount("u1")).rejects.toMatchObject({ code: "ACCOUNT_HAS_RUNNING_ERRAND" });
      expect(perms.buildPauseSign).not.toHaveBeenCalled();
      expect(auth.revokeAll).not.toHaveBeenCalled();
      expect(jobs.enqueue).not.toHaveBeenCalled();
    }
  });

  it("prepare는 체인 멈춤 서명만 준다 (서버 멈춤을 켜지 않는다: users에 쓰지 않는다)", async () => {
    const { svc, perms, users } = make();
    expect(await svc.prepareDelete("u1")).toEqual(STEP);
    expect(perms.buildPauseSign).toHaveBeenCalledWith("u1", undefined);
    expect(users.remove).not.toHaveBeenCalled();
  });

  it("멈춤이 확인되지 않으면 아무것도 지우지 않는다 (POUCHI_TIMEOUT)", async () => {
    const { svc, auth, jobs } = make({ paused: false });
    await expect(svc.deleteAccount("u1")).rejects.toMatchObject({ code: "POUCHI_TIMEOUT" });
    expect(auth.revokeAll).not.toHaveBeenCalled();
    expect(jobs.enqueue).not.toHaveBeenCalled();
  });

  it("확인되면 세션을 거두고 account.purge 작업을 userId 키로 넣는다. 작업은 처리기를 기다린 뒤 사용자 행을 맨 마지막에 지운다", async () => {
    const { svc, auth, jobs, calls } = make({ paused: true });
    await svc.deleteAccount("u1");
    expect(auth.revokeAll).toHaveBeenCalledWith("u1");
    expect(jobs.enqueue).toHaveBeenCalledWith(JOB_ACCOUNT_PURGE, "u1", { userId: "u1" });
    await svc.purge("u1");
    expect(calls).toEqual(["revoke", "handler", "remove"]);
  });

  it("처리기가 하나라도 실패하면 작업이 던져(재시도) 사용자 행은 남는다", async () => {
    const { svc, users } = make({ paused: true, handlerFails: true });
    await expect(svc.purge("u1")).rejects.toThrow();
    expect(users.remove).not.toHaveBeenCalled();
  });

  it("HTTP: POST /me/delete/prepare는 서명 지시, DELETE /me는 204, 막히면 오류 코드", async () => {
    const m = make({ paused: true });
    @Module({ controllers: [AccountController], providers: [{ provide: AccountService, useValue: m.svc }] })
    class TestModule {}
    const app = await startApp({ imports: [TestModule, fakeSessionModule({ tok: authUser("u1", W) })] });
    try {
      expect((await app.call("POST", "/me/delete/prepare")).status).toBe(401);
      expect((await callRoute(app, API_ROUTES.meDeletePrepare, { token: "tok" })).status).toBe(200);
      expect((await callRoute(app, API_ROUTES.meDelete, { token: "tok", body: { result: {} } })).status).toBe(204);
      m.errands.hasRunning.mockResolvedValue(true);
      const blocked = await app.call("DELETE", "/me", { token: "tok", body: { result: {} } });
      expect(blocked.status).toBeGreaterThanOrEqual(400);
      expect((blocked.json as { error: { code: string } }).error.code).toBe("ACCOUNT_HAS_RUNNING_ERRAND");
    } finally {
      await app.close();
    }
  });

  it("HTTP: 같은 Idempotency-Key로 다시 물으면 prepare도 DELETE도 첫 결과 (서명 요청, 세션 거둠, 작업 넣기는 한 번). 서버가 오류로 답한 것은 기억하지 않는다", async () => {
    const m = make({ paused: true });
    @Module({ controllers: [AccountController], providers: [{ provide: AccountService, useValue: m.svc }] })
    class TestModule {}
    const app = await startApp({ imports: [TestModule, fakeSessionModule({ tok: authUser("u1", W) })] });
    try {
      const headers = { "Idempotency-Key": "press-0000001" };
      const a = await app.call("POST", "/me/delete/prepare", { token: "tok", headers });
      const b = await app.call("POST", "/me/delete/prepare", { token: "tok", headers });
      expect(b.json).toEqual(a.json);
      expect(m.perms.buildPauseSign).toHaveBeenCalledTimes(1);
      expect(m.perms.buildPauseSign).toHaveBeenCalledWith("u1", "press-0000001");
      const d1 = await app.call("DELETE", "/me", { token: "tok", body: { result: {} }, headers: { "Idempotency-Key": "press-0000002" } });
      const d2 = await app.call("DELETE", "/me", { token: "tok", body: { result: {} }, headers: { "Idempotency-Key": "press-0000002" } });
      expect([d1.status, d2.status]).toEqual([204, 204]);
      expect(m.auth.revokeAll).toHaveBeenCalledTimes(1);
      expect(m.jobs.enqueue).toHaveBeenCalledTimes(1);
      // 막혀서 오류로 답한 DELETE는 같은 키로 다시 눌러도 다시 실행한다
      m.errands.hasRunning.mockResolvedValue(true);
      const h3 = { "Idempotency-Key": "press-0000003" };
      expect((await app.call("DELETE", "/me", { token: "tok", body: { result: {} }, headers: h3 })).status).toBeGreaterThanOrEqual(400);
      m.errands.hasRunning.mockResolvedValue(false);
      expect((await app.call("DELETE", "/me", { token: "tok", body: { result: {} }, headers: h3 })).status).toBe(204);
      expect(m.auth.revokeAll).toHaveBeenCalledTimes(2);
    } finally {
      await app.close();
    }
  });
});
