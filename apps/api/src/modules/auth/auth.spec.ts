import { EventEmitter2 } from "@nestjs/event-emitter";
import { API_ROUTES, ErrorResponseSchema } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { CLOCK } from "../../common/clock";
import { DbModule } from "../../db/db.module";
import { MOCK_LOGIN_PREFIX } from "../pouchi/mock-pouchi.adapter";
import { AuthModule } from "./auth.module";
import { AuthService, SESSION_TTL_MS } from "./auth.service";

/**
 * 인증 통합 시험: 실제 auth, users, agents, identity, pouchi(mock) 모듈과 실제 세션 가드를 올린다.
 * 로그인으로 받은 세션 토큰으로 다른 경로(GET /me)를 불러 가드까지 본다.
 */
describe("auth (통합)", () => {
  let t: TestDb;
  let app: TestApp;
  const clock = { now: 1_800_000_000_000, nowMs() { return this.now; } };

  beforeAll(async () => {
    t = await createTestDb();
    app = await startApp({ imports: [DbModule, AuthModule], config: { databaseUrl: t.url } }, (b) => b.overrideProvider(CLOCK).useValue(clock));
  });
  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  const login = (name: string) => callRoute(app, API_ROUTES.authPouchiSession, { body: { kind: "session_handle", value: MOCK_LOGIN_PREFIX + name } });

  it("로그인하면 세션 토큰과 user를 주고, 그 토큰으로 GET /me가 된다 (처음이라 용이 이름, 종은 없다)", async () => {
    const { data } = await login("alice");
    expect(data.sessionToken.length).toBeGreaterThan(30);
    expect(data.user).toMatchObject({ verifyDeferred: false, wakeDeferred: false });
    expect(data.user.yongiName).toBeUndefined();
    const me = await callRoute(app, API_ROUTES.meGet, { token: data.sessionToken });
    expect(me.data.agent.awake).toBe(false);
    expect(me.data.user.displayName).toBe(data.user.displayName);
  });

  it("DB에는 토큰 원문이 아니라 해시만 있다", async () => {
    const { data } = await login("bob");
    const rows = await t.pool.query("select id from sessions");
    expect(rows.rows.map((r: { id: string }) => r.id)).not.toContain(data.sessionToken);
    expect(JSON.stringify(rows.rows)).not.toContain(data.sessionToken);
  });

  it("같은 지갑으로 다시 로그인하면 같은 사용자, 세션은 따로 (사용자와 용이 행은 하나)", async () => {
    const a = await login("carol");
    const b = await login("carol");
    expect(b.data.sessionToken).not.toBe(a.data.sessionToken);
    expect(b.data.user.displayName).toBe(a.data.user.displayName);
    const accounts = await t.pool.query("select user_id from pouchi_accounts where wallet_id = 'mock-wallet-carol'");
    expect(accounts.rowCount).toBe(1);
    const userId = accounts.rows[0].user_id;
    expect((await t.pool.query("select 1 from agents where user_id = $1", [userId])).rowCount).toBe(1);
    expect((await t.pool.query("select 1 from sessions where user_id = $1", [userId])).rowCount).toBe(2);
  });

  it("위조된 로그인 결과는 거절한다 (AUTH_REQUIRED 401, 사용자 행을 만들지 않는다)", async () => {
    const before = (await t.pool.query("select count(*)::int as n from users")).rows[0].n;
    const res = await app.call("POST", "/auth/pouchi/session", { body: { kind: "access_token", value: "forged-value" } });
    expect(res.status).toBe(401);
    expect(ErrorResponseSchema.parse(res.json).error.code).toBe("AUTH_REQUIRED");
    expect((await t.pool.query("select count(*)::int as n from users")).rows[0].n).toBe(before);
  });

  it("틀린 본문은 VALIDATION 400", async () => {
    const res = await app.call("POST", "/auth/pouchi/session", { body: { kind: "other", value: "x" } });
    expect(res.status).toBe(400);
  });

  it("세션이 없거나 모르는 토큰이면 401", async () => {
    expect((await app.call("GET", "/me")).status).toBe(401);
    expect((await app.call("GET", "/me", { token: "unknown-token" })).status).toBe(401);
  });

  it("세션은 30일 뒤 만료되어 401 (그 전에는 통과)", async () => {
    const { data } = await login("dave");
    clock.now += SESSION_TTL_MS - 1;
    expect((await app.call("GET", "/me", { token: data.sessionToken })).status).toBe(200);
    clock.now += 1;
    expect((await app.call("GET", "/me", { token: data.sessionToken })).status).toBe(401);
    clock.now = 1_800_000_000_000;
  });

  it("로그아웃은 204이고 즉시 그 세션만 폐기한다 (다른 세션은 그대로)", async () => {
    const a = await login("erin");
    const b = await login("erin");
    await callRoute(app, API_ROUTES.authLogout, { token: a.data.sessionToken });
    expect((await app.call("GET", "/me", { token: a.data.sessionToken })).status).toBe(401);
    expect((await app.call("GET", "/me", { token: b.data.sessionToken })).status).toBe(200);
    // 두 번 로그아웃해도 401 (이미 폐기)
    expect((await app.call("POST", "/auth/logout", { token: a.data.sessionToken })).status).toBe(401);
  });

  it("revokeAll: 그 사용자의 모든 세션이 401이 된다, 다른 사용자는 그대로", async () => {
    const a1 = await login("frank");
    const a2 = await login("frank");
    const other = await login("gina");
    const userId = (await t.pool.query("select user_id from pouchi_accounts where wallet_id = 'mock-wallet-frank'")).rows[0].user_id;
    await app.app.get(AuthService).revokeAll(userId);
    expect((await app.call("GET", "/me", { token: a1.data.sessionToken })).status).toBe(401);
    expect((await app.call("GET", "/me", { token: a2.data.sessionToken })).status).toBe(401);
    expect((await app.call("GET", "/me", { token: other.data.sessionToken })).status).toBe(200);
  });

  it("account.deleted 사건을 받으면 그 사용자의 세션 행을 지운다", async () => {
    const { data } = await login("hank");
    const userId = (await t.pool.query("select user_id from pouchi_accounts where wallet_id = 'mock-wallet-hank'")).rows[0].user_id;
    await app.app.get(EventEmitter2).emitAsync("account.deleted", { userId });
    expect((await t.pool.query("select 1 from sessions where user_id = $1", [userId])).rowCount).toBe(0);
    expect((await app.call("GET", "/me", { token: data.sessionToken })).status).toBe(401);
  });
});
