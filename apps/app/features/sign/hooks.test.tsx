import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { createTestApp } from "../../testing/render";
import type { TestApp } from "../../testing/render";
import { resetIdempotencyKeys } from "../../lib/idempotency";
import { createQueryClient, ServicesProvider } from "../../lib/services";
import { usePausePrepare } from "../errands/hooks/use-errand-actions";
import { useWakeComplete, useWakePrepare } from "../onboarding/hooks/use-wake";
import { useDeleteAccount, useDeleteAccountPrepare, usePauseComplete, usePermsComplete } from "./hooks";

beforeEach(resetIdempotencyKeys);

const STEP = { sign: { mode: "request", requestId: "req-1", title: "모두 멈추기", expiresAtMs: 1 }, summary: [] };
const PAUSED = { paused: { chain: true, server: true } };
const AGENT = { agent: { awake: false, wakeSteps: [{ id: "register", label: "신분증", state: "now" }] } };

type Seen = { key: string | undefined; auth: string | undefined };
/** 첫 `failFirst`번은 응답 없이 끊기고(네트워크 오류), 그다음은 reply. 받은 Idempotency-Key를 적는다. */
function flaky(app: TestApp, route: string, reply: { status?: number; body?: unknown }, failFirst: number): Seen[] {
  const seen: Seen[] = [];
  app.mockApi.on(route, ({ headers }) => {
    seen.push({ key: headers["Idempotency-Key"], auth: headers.Authorization });
    if (seen.length <= failFirst) throw new Error("connection reset");
    return reply;
  });
  return seen;
}

async function hook<T>(app: TestApp, use: () => T) {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ServicesProvider services={app.services}>
      <QueryClientProvider client={createQueryClient()}>{children}</QueryClientProvider>
    </ServicesProvider>
  );
  return (await renderHook(use, { wrapper })).result;
}

describe("멈춤 prepare (usePausePrepare)", () => {
  it("응답을 못 받으면 같은 키로 한 번 더 묻고 서버가 준 첫 서명 지시를 쓴다", async () => {
    const app = createTestApp();
    const seen = flaky(app, "POST /api/perms/pause/prepare", { body: STEP }, 1);
    const result = await hook(app, usePausePrepare);
    expect(await result.current(true)).toEqual(STEP);
    expect(seen).toHaveLength(2);
    expect(seen[0]?.key).toBeTruthy();
    expect(seen[1]?.key).toBe(seen[0]?.key);
    expect(app.mockApi.requests.map((r) => r.body)).toEqual([{ paused: true }, { paused: true }]);
  });

  it("두 번 다 못 받으면 던지고 더 보내지 않는다. 사람이 다시 누르면 같은 키 (한 번 더만)", async () => {
    const app = createTestApp();
    const seen = flaky(app, "POST /api/perms/pause/prepare", { body: STEP }, 2);
    const result = await hook(app, usePausePrepare);
    await expect(result.current(false)).rejects.toMatchObject({ name: "ApiNetworkError" });
    expect(seen).toHaveLength(2);
    expect(await result.current(false)).toEqual(STEP); // 세 번째 요청(누름 두 번째의 첫 요청)이 성공
    expect(seen).toHaveLength(3);
    expect(new Set(seen.map((s) => s.key)).size).toBe(1);
  });

  it("서버가 오류로 답하면 다시 보내지 않는다", async () => {
    const app = createTestApp();
    const seen = flaky(app, "POST /api/perms/pause/prepare", { status: 409, body: { error: { code: "CHAIN_PAUSED", message: "x" } } }, 0);
    const result = await hook(app, usePausePrepare);
    await expect(result.current(true)).rejects.toMatchObject({ code: "CHAIN_PAUSED" });
    expect(seen).toHaveLength(1);
  });
});

describe("판정 (한도, 멈춤)", () => {
  it("한도 complete: 응답을 못 받으면 같은 키로 한 번 더", async () => {
    const app = createTestApp();
    const perm = {
      perm: {
        serviceId: "order-mock", name: "주문 서비스", icon: "order", enabled: true, perTxCap: "1", periodLimit: "10", windowSec: 60, expiresAtMs: 0, used: "0", resetAtMs: 0,
        text: { until: "", used: "0원 씀", limit: "10원까지", perTx: "1원" }, ratio: 0,
      },
    };
    const seen = flaky(app, "POST /api/perms/order-mock/complete", { body: perm }, 1);
    const result = await hook(app, usePermsComplete);
    expect(await result.current("order-mock", { resultHandle: "h1" })).toEqual(perm);
    expect(seen).toHaveLength(2);
    expect(seen[1]?.key).toBe(seen[0]?.key);
  });

  it("멈춤 complete: 같은 키로 한 번 더, 두 번째 응답이 결과", async () => {
    const app = createTestApp();
    const seen = flaky(app, "POST /api/perms/pause/complete", { body: PAUSED }, 1);
    const result = await hook(app, usePauseComplete);
    expect(await result.current({ resultHandle: "h2" })).toEqual(PAUSED);
    expect(seen).toHaveLength(2);
    expect(seen[1]?.key).toBe(seen[0]?.key);
  });
});

describe("깨우기 (useWakePrepare, useWakeComplete)", () => {
  it("prepare: 같은 키로 한 번 더 (단계가 있어도 같다)", async () => {
    const app = createTestApp();
    const seen = flaky(app, "POST /api/agent/wake/prepare", { body: STEP }, 1);
    const result = await hook(app, useWakePrepare);
    expect(await result.current.mutateAsync("enroll")).toEqual(STEP);
    expect(seen).toHaveLength(2);
    expect(seen[1]?.key).toBe(seen[0]?.key);
    expect(app.mockApi.requests.map((r) => r.body)).toEqual([{ step: "enroll" }, { step: "enroll" }]);
  });

  it("complete: 같은 키로 한 번 더, 두 번 다 못 받으면 거기서 멈춘다", async () => {
    const app = createTestApp();
    const seen = flaky(app, "POST /api/agent/wake/complete", { body: AGENT }, 2);
    const result = await hook(app, useWakeComplete);
    await expect(result.current.mutateAsync({ resultHandle: "h3" })).rejects.toMatchObject({ name: "ApiNetworkError" });
    expect(seen).toHaveLength(2);
    expect(seen[1]?.key).toBe(seen[0]?.key);
  });
});

describe("계정 지우기", () => {
  it("prepare: 같은 키로 한 번 더", async () => {
    const app = createTestApp();
    const seen = flaky(app, "POST /api/me/delete/prepare", { body: STEP }, 1);
    const result = await hook(app, useDeleteAccountPrepare);
    expect(await result.current()).toEqual(STEP);
    expect(seen).toHaveLength(2);
    expect(seen[1]?.key).toBe(seen[0]?.key);
  });

  it("DELETE /me: 응답을 못 받고 다시 물었더니 세션 거절이면 첫 요청의 성공으로 읽고 세션을 지운다", async () => {
    const app = createTestApp();
    const seen: Seen[] = [];
    app.mockApi.on("DELETE /api/me", ({ headers }) => {
      seen.push({ key: headers["Idempotency-Key"], auth: headers.Authorization });
      if (seen.length === 1) throw new Error("connection reset"); // 서버는 처리했지만 응답을 잃었다
      return { status: 401, body: { error: { code: "AUTH_REQUIRED", message: "세션이 없다" } } }; // 세션은 이미 거두어졌다
    });
    await app.session.set("tok");
    const result = await hook(app, useDeleteAccount);
    await result.current({ resultHandle: "h4" });
    expect(seen).toHaveLength(2);
    expect(seen[1]?.key).toBe(seen[0]?.key);
    expect(await app.session.get()).toBeNull();
  });

  it("DELETE /me: 첫 요청이 곧바로 세션 거절이면 (응답을 잃은 적 없음) 오류이고 세션을 지우지 않는다", async () => {
    const app = createTestApp();
    app.mockApi.on("DELETE /api/me", { status: 401, body: { error: { code: "AUTH_REQUIRED", message: "세션이 없다" } } });
    await app.session.set("tok");
    const result = await hook(app, useDeleteAccount);
    await expect(result.current({})).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
    expect(app.mockApi.count("DELETE /api/me")).toBe(1);
    expect(await app.session.get()).toBe("tok");
  });

  it("DELETE /me: 서버가 다른 오류(진행 중 심부름)로 답하면 다시 보내지 않고 세션도 그대로", async () => {
    const app = createTestApp();
    app.mockApi.on("DELETE /api/me", { status: 409, body: { error: { code: "ACCOUNT_HAS_RUNNING_ERRAND", message: "x" } } });
    await app.session.set("tok");
    const result = await hook(app, useDeleteAccount);
    await expect(result.current({})).rejects.toMatchObject({ code: "ACCOUNT_HAS_RUNNING_ERRAND" });
    expect(app.mockApi.count("DELETE /api/me")).toBe(1);
    expect(await app.session.get()).toBe("tok");
  });

  it("DELETE /me: 두 번 다 못 받았다가 사람이 다시 눌렀더니 세션 거절이면 앞선 응답 손실의 성공으로 읽는다", async () => {
    const app = createTestApp();
    let calls = 0;
    app.mockApi.on("DELETE /api/me", () => {
      calls += 1;
      if (calls <= 2) throw new Error("offline");
      return { status: 401, body: { error: { code: "AUTH_REQUIRED", message: "x" } } };
    });
    await app.session.set("tok");
    const result = await hook(app, useDeleteAccount);
    await expect(result.current({ resultHandle: "h5" })).rejects.toMatchObject({ name: "ApiNetworkError" });
    expect(await app.session.get()).toBe("tok");
    await result.current({ resultHandle: "h5" });
    expect(await app.session.get()).toBeNull();
  });
});
