import { Module } from "@nestjs/common";
import type { Address } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { AgentsController } from "./agents.controller";
import { AgentsService } from "./agents.service";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const W = ("0x" + "00".repeat(19) + "c8") as Address;

describe("깨우기 경로: 같은 Idempotency-Key로 다시 물으면 첫 결과", () => {
  let app: TestApp;
  const seen: Array<[string, unknown[]]> = [];
  beforeAll(async () => {
    let n = 0;
    const svc = {
      prepareWake: async (...a: unknown[]) => (seen.push(["prepare", a]), { sign: { mode: "request", requestId: "req-" + ++n, title: "깨우기", expiresAtMs: 1 }, summary: [] }),
      completeWake: async (...a: unknown[]) => (seen.push(["complete", a]), { awake: false, wakeSteps: [{ id: "register", label: "신분증", state: "done" }] }),
    };
    @Module({ controllers: [AgentsController], providers: [{ provide: AgentsService, useValue: svc }] })
    class TestModule {}
    app = await startApp({ imports: [TestModule, fakeSessionModule({ tok: authUser("u1", W) })] });
  });
  afterAll(async () => {
    await app.close();
  });
  const count = (name: string) => seen.filter(([n]) => n === name).length;

  it("prepare: 같은 키는 한 번만 실행하고 같은 지시, 키가 없거나 다르면 새로 실행. 단계가 다르면 같은 키여도 따로", async () => {
    const h = { "Idempotency-Key": "press-0000001" };
    const a = await app.call("POST", "/agent/wake/prepare", { token: "tok", body: {}, headers: h });
    const b = await app.call("POST", "/agent/wake/prepare", { token: "tok", body: {}, headers: h });
    expect(b.json).toEqual(a.json);
    expect(count("prepare")).toBe(1);
    await app.call("POST", "/agent/wake/prepare", { token: "tok", body: { step: "enroll" }, headers: h });
    expect(count("prepare")).toBe(2);
    await app.call("POST", "/agent/wake/prepare", { token: "tok", body: {} });
    await app.call("POST", "/agent/wake/prepare", { token: "tok", body: {} });
    expect(count("prepare")).toBe(4);
  });

  it("complete: 같은 키는 첫 결과, 키가 없으면 매번 체인을 읽는다", async () => {
    const h = { "Idempotency-Key": "press-0000002" };
    const a = await app.call("POST", "/agent/wake/complete", { token: "tok", body: { result: {} }, headers: h });
    const b = await app.call("POST", "/agent/wake/complete", { token: "tok", body: { result: {} }, headers: h });
    expect(b.json).toEqual(a.json);
    expect(count("complete")).toBe(1);
    await app.call("POST", "/agent/wake/complete", { token: "tok", body: { result: {} } });
    expect(count("complete")).toBe(2);
  });
});
