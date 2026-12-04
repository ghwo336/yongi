import { QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { createTestApp } from "../../testing/render";
import type { TestApp } from "../../testing/render";
import { IDEMPOTENCY_KEY_TTL_MS, hasPendingIdempotencyKey, resetIdempotencyKeys } from "../../lib/idempotency";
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

  it("DELETE /me가 끝나면 KYC 쿠키를 정리하고 (실패해도 계속) 세션을 지운다", async () => {
    const app = createTestApp();
    app.mockApi.on("DELETE /api/me", { status: 204 });
    app.kyc.clear.mockRejectedValueOnce(new Error("x"));
    await app.session.set("tok");
    const result = await hook(app, useDeleteAccount);
    await result.current({});
    expect(app.kyc.clear).toHaveBeenCalledTimes(1);
    expect(await app.session.get()).toBeNull();
  });

  it("DELETE /me: 응답을 못 받고 다시 물었더니 세션 거절이면 지워졌다고 단정하지 않는다 (오류로 던지고 세션은 건드리지 않는다)", async () => {
    const app = createTestApp();
    const seen: Seen[] = [];
    app.mockApi.on("DELETE /api/me", ({ headers }) => {
      seen.push({ key: headers["Idempotency-Key"], auth: headers.Authorization });
      if (seen.length === 1) throw new Error("connection reset");
      return { status: 401, body: { error: { code: "AUTH_REQUIRED", message: "세션이 없다" } } };
    });
    await app.session.set("tok");
    const result = await hook(app, useDeleteAccount);
    await expect(result.current({ resultHandle: "h4" })).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
    expect(seen).toHaveLength(2);
    expect(seen[1]?.key).toBe(seen[0]?.key);
    expect(app.session.get()).toBe("tok"); // 세션 거절 처리(Start로)는 api 클라이언트의 onAuthRequired가 한다
    expect(app.onAuthRequired).toHaveBeenCalled();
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
});

describe("남은 키의 수명과 반대 방향", () => {
  it("응답을 못 받아 남은 키는 9분 안에는 같은 키로 보낸다", async () => {
    const app = createTestApp();
    const seen = flaky(app, "POST /api/perms/pause/prepare", { body: STEP }, 2);
    const result = await hook(app, usePausePrepare);
    const now = Date.now();
    const spy = jest.spyOn(Date, "now").mockReturnValue(now);
    await expect(result.current(true)).rejects.toMatchObject({ name: "ApiNetworkError" }); // 요청 둘이 다 끊겼다
    spy.mockReturnValue(now + IDEMPOTENCY_KEY_TTL_MS - 1);
    expect(await result.current(true)).toEqual(STEP);
    spy.mockRestore();
    expect(seen).toHaveLength(3);
    expect(new Set(seen.map((x) => x.key)).size).toBe(1);
  });

  it("9분이 지나면 남은 키를 버리고 새 키로 보낸다", async () => {
    const app = createTestApp();
    const seen = flaky(app, "POST /api/perms/pause/prepare", { body: STEP }, 2);
    const result = await hook(app, usePausePrepare);
    const now = Date.now();
    const spy = jest.spyOn(Date, "now").mockReturnValue(now);
    await expect(result.current(true)).rejects.toMatchObject({ name: "ApiNetworkError" });
    spy.mockReturnValue(now + IDEMPOTENCY_KEY_TTL_MS);
    expect(await result.current(true)).toEqual(STEP);
    spy.mockRestore();
    expect(seen).toHaveLength(3);
    expect(seen[2]?.key).not.toBe(seen[0]?.key);
  });

  it("깨우기(반대 방향)가 서버에 닿으면 멈추기에서 남은 키를 버린다. 판정이 끝나도 둘 다 버린다", async () => {
    const app = createTestApp();
    const seen = flaky(app, "POST /api/perms/pause/prepare", { body: STEP }, 2);
    const result = await hook(app, usePausePrepare);
    await expect(result.current(true)).rejects.toMatchObject({ name: "ApiNetworkError" });
    expect(hasPendingIdempotencyKey("pause-prepare:true")).toBe(true);
    await result.current(false); // 서버에 닿음
    expect(hasPendingIdempotencyKey("pause-prepare:true")).toBe(false);
    await result.current(true);
    expect(seen[seen.length - 1]?.key).not.toBe(seen[0]?.key); // 새 누름은 새 키
    // 판정 성공도 두 방향을 모두 비운다
    app.mockApi.on("POST /api/perms/pause/prepare", () => {
      throw new Error("offline");
    });
    await result.current(true).catch(() => undefined);
    expect(hasPendingIdempotencyKey("pause-prepare:true")).toBe(true);
    app.mockApi.on("POST /api/perms/pause/complete", { body: PAUSED });
    const complete = await hook(app, usePauseComplete);
    await complete.current({});
    expect(hasPendingIdempotencyKey("pause-prepare:true")).toBe(false);
  });
});
