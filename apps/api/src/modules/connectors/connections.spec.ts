import { Logger, Module } from "@nestjs/common";
import { API_ROUTES, ConnectionViewSchema, ServiceViewSchema } from "@yongi/shared";
import type { Address } from "@yongi/shared";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { testConfig } from "../../../test/config";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { authUser, fakeSessionModule } from "../../../test/session";
import { decryptText } from "../../common/crypto";
import { connections } from "../../db/schema";
import { ConnectionsRepository } from "./connections.repository";
import { ConnectionsService } from "./connections.service";
import { ConnectorsController } from "./connectors.controller";
import { GOOGLE_OAUTH, GoogleOAuthError } from "./google-oauth";
import type { GoogleOAuthPort, GoogleTokens } from "./google-oauth";

const KEY = "test-connection-key";
const GOOGLE = { clientId: "cid", clientSecret: "csecret", tokenKey: KEY };
const READ_SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly";
const W = ("0x" + "00".repeat(19) + "c3") as Address;
const NOW = Date.UTC(2026, 11, 5, 3, 0, 0);

class FakeOAuth implements GoogleOAuthPort {
  exchanges: Array<Record<string, string>> = [];
  revoked: string[] = [];
  next: GoogleTokens | GoogleOAuthError = { accessToken: "acc-1", refreshToken: "ref-1", expiresInSec: 3600, scopes: [READ_SCOPE] };
  async exchange(args: Record<string, string>): Promise<GoogleTokens> {
    this.exchanges.push(args);
    if (this.next instanceof GoogleOAuthError) throw this.next;
    return this.next;
  }
  async refresh(): Promise<never> {
    throw new Error("이 시험은 갱신을 쓰지 않는다 (connections.with-connection.spec.ts)");
  }
  async revoke(token: string): Promise<boolean> {
    this.revoked.push(token);
    return true;
  }
}

describe("연결 (실제 Postgres, 구글은 가짜 포트)", () => {
  let t: TestDb;
  let oauth: FakeOAuth;
  let userId: string;
  const clock = { nowMs: () => NOW };
  const make = (google: boolean | { clientId: string; tokenKey: string }): ConnectionsService =>
    new ConnectionsService(new ConnectionsRepository(t.db), oauth, testConfig(google === false ? {} : { google: google === true ? GOOGLE : google }), clock as never);

  beforeAll(async () => {
    t = await createTestDb();
  });
  afterAll(async () => {
    await t.drop();
  });
  beforeEach(async () => {
    oauth = new FakeOAuth();
    await t.db.delete(connections);
    userId = await insertUser(t.db);
  });

  const body = { code: "c", codeVerifier: "v", redirectUri: "yongi://cb" };

  it("설정이 없으면 구글을 부르지 않고 설정 없음으로 거절한다", async () => {
    await expect(make(false).exchangeGoogle(userId, body)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", message: expect.stringContaining("설정 없음") });
    expect(oauth.exchanges).toEqual([]);
  });

  it("설치형(iOS) 클라이언트: 시크릿 없이도 교환하고 시크릿 칸을 보내지 않는다", async () => {
    const { connection } = await make({ clientId: "ios-cid", tokenKey: KEY }).exchangeGoogle(userId, { ...body, redirectUri: "com.googleusercontent.apps.x:/oauthredirect" });
    expect(connection.status).toBe("connected");
    expect(oauth.exchanges[0]).toMatchObject({ clientId: "ios-cid", redirectUri: "com.googleusercontent.apps.x:/oauthredirect" });
    expect(oauth.exchanges[0]).not.toHaveProperty("clientSecret");
  });

  it("구글이 클라이언트를 알아보지 못하면(401, invalid_client) 사용자 오류가 아니라 서비스 불가로 보내고 설정 불일치를 로그에 남긴다", async () => {
    const log = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    oauth.next = new GoogleOAuthError("misconfigured", "x");
    await expect(make(true).exchangeGoogle(userId, body)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(log).toHaveBeenCalledTimes(1);
    const text = String(log.mock.calls[0]?.[0]);
    expect(text).toContain("구글 클라이언트 설정 불일치");
    for (const secret of ["c", "v"]) expect(text.split(/\W+/)).not.toContain(secret + "x");
    expect(await t.db.select().from(connections)).toHaveLength(0);
    log.mockRestore();
  });

  it("교환하면 토큰은 암호화해 저장하고 응답에는 id, 서비스, 상태만 있다", async () => {
    const { connection } = await make(true).exchangeGoogle(userId, body);
    expect(ConnectionViewSchema.parse(connection)).toEqual({ id: connection.id, serviceId: "google-calendar", status: "connected", level: "read" });
    expect(oauth.exchanges[0]).toMatchObject({ code: "c", codeVerifier: "v", redirectUri: "yongi://cb", clientId: "cid", clientSecret: "csecret" });
    const [row] = await t.db.select().from(connections);
    expect(row?.tokenEnc).not.toContain("acc-1");
    expect(row?.tokenEnc.startsWith("v1:")).toBe(true);
    expect(JSON.parse(decryptText(KEY, row?.tokenEnc ?? ""))).toEqual({ accessToken: "acc-1", refreshToken: "ref-1" });
    expect(row?.scopes).toEqual([READ_SCOPE]);
    expect(row?.expiresAt?.getTime()).toBe(NOW + 3600_000);
  });

  it("다시 연결하면 행 하나를 덮어쓴다 (id 그대로)", async () => {
    const svc = make(true);
    const a = await svc.exchangeGoogle(userId, body);
    oauth.next = { accessToken: "acc-2", expiresInSec: 60, scopes: [READ_SCOPE] };
    const b = await svc.exchangeGoogle(userId, body);
    expect(b.connection.id).toBe(a.connection.id);
    expect(await t.db.select().from(connections)).toHaveLength(1);
  });

  it("구글이 코드를 거절하면 VALIDATION, 닿지 않으면 SERVICE_UNAVAILABLE, 저장은 없다", async () => {
    oauth.next = new GoogleOAuthError("rejected", "x");
    await expect(make(true).exchangeGoogle(userId, body)).rejects.toMatchObject({ code: "VALIDATION" });
    oauth.next = new GoogleOAuthError("unavailable", "x");
    await expect(make(true).exchangeGoogle(userId, body)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect(await t.db.select().from(connections)).toEqual([]);
  });

  it("쓰기 범위가 섞여 오면 저장하지 않고 받은 토큰을 폐기한다", async () => {
    oauth.next = { accessToken: "acc-w", refreshToken: "ref-w", expiresInSec: 60, scopes: ["https://www.googleapis.com/auth/calendar"] };
    await expect(make(true).exchangeGoogle(userId, body)).rejects.toMatchObject({ code: "VALIDATION" });
    expect(oauth.revoked).toEqual(["ref-w"]);
    expect(await t.db.select().from(connections)).toEqual([]);
  });

  it("목록 밖 범위(쓰기, 메일, 낯선 범위)가 하나라도 섞이면 거절하고 폐기한다. 일정 읽기 범위가 없어도 거절", async () => {
    for (const scopes of [[READ_SCOPE, "https://www.googleapis.com/auth/gmail.readonly"], [READ_SCOPE, "https://www.googleapis.com/auth/calendar"], [READ_SCOPE, "https://www.googleapis.com/auth/calendar.events.owned"], ["openid", "email"], [READ_SCOPE, "https://www.googleapis.com/auth/calendar.readonlyX"]]) {
      oauth.revoked.length = 0;
      oauth.next = { accessToken: "a", refreshToken: "r-x", expiresInSec: 60, scopes };
      await expect(make(true).exchangeGoogle(userId, body), scopes.join(" ")).rejects.toMatchObject({ code: "VALIDATION" });
      expect(oauth.revoked).toEqual(["r-x"]);
    }
    expect(await t.db.select().from(connections)).toEqual([]);
    oauth.next = { accessToken: "a", refreshToken: "r", expiresInSec: 60, scopes: ["openid", "email", "profile", READ_SCOPE] };
    await make(true).exchangeGoogle(userId, body);
    expect(await t.db.select().from(connections)).toHaveLength(1);
  });

  it("쓰기 범위 calendar.events는 증분 동의로 받는다: level이 read_write가 되고, 읽기만 받으면 read (Y-31)", async () => {
    const WRITE = "https://www.googleapis.com/auth/calendar.events";
    oauth.next = { accessToken: "a", refreshToken: "r", expiresInSec: 60, scopes: ["openid", "email", READ_SCOPE] };
    const read = await make(true).exchangeGoogle(userId, body);
    expect(read.connection.level).toBe("read");
    oauth.next = { accessToken: "a2", refreshToken: "r2", expiresInSec: 60, scopes: ["openid", "email", READ_SCOPE, WRITE] };
    const more = await make(true).exchangeGoogle(userId, body);
    expect(more.connection.level).toBe("read_write");
    expect(await t.db.select().from(connections)).toHaveLength(1);
    expect((await make(true).list(userId))[0]?.level).toBe("read_write");
    // calendar.events만 와도 일정 범위가 있는 것으로 본다 (읽기도 포함하는 범위)
    oauth.next = { accessToken: "a3", refreshToken: "r3", expiresInSec: 60, scopes: ["openid", WRITE] };
    expect((await make(true).exchangeGoogle(userId, body)).connection.level).toBe("read_write");
  });

  it("서비스 목록: 연결 전에는 구글만 연결 가능, 연결 뒤에는 connectionId와 끊기 글", async () => {
    const svc = make(true);
    const before = await svc.services(userId);
    before.forEach((s) => ServiceViewSchema.parse(s));
    expect(before.map((s) => s.id)).toEqual(["google-calendar", "transport-mock", "reservation-mock", "order-mock", "call"]);
    expect(before[0]).toMatchObject({ connectable: true, connected: false });
    expect(before[0]?.connectionId).toBeUndefined();
    expect(before.slice(1).every((s) => s.connected && !s.connectable)).toBe(true);
    const { connection } = await svc.exchangeGoogle(userId, body);
    const after = await svc.services(userId);
    expect(after[0]).toMatchObject({ connected: true, connectionId: connection.id });
    expect(after[0]?.disconnect?.lines).toHaveLength(3);
    expect(after[0]?.disconnect?.say).toBe("구글 캘린더 연결을 끊었어용. 언제든 다시 켤 수 있어용.");
  });

  it("끊기: 토큰을 폐기하고 행을 지운다. 남의 연결과 없는 연결은 NOT_FOUND", async () => {
    const svc = make(true);
    const { connection } = await svc.exchangeGoogle(userId, body);
    const other = await insertUser(t.db);
    await expect(svc.disconnect(other, connection.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(svc.disconnect(userId, "not-a-uuid")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await svc.list(userId)).toHaveLength(1);
    await svc.disconnect(userId, connection.id);
    expect(oauth.revoked).toEqual(["ref-1"]);
    expect(await svc.list(userId)).toEqual([]);
    await expect(svc.disconnect(userId, connection.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("계정을 지우면 그 사용자의 연결 행이 사라진다 (멱등)", async () => {
    const svc = make(true);
    await svc.exchangeGoogle(userId, body);
    await svc.onAccountDeleted({ userId });
    await svc.onAccountDeleted({ userId });
    expect(await svc.list(userId)).toEqual([]);
  });
});

describe("연결 경로 (가짜 서비스)", () => {
  let app: TestApp;
  const seen: Array<[string, unknown[]]> = [];
  beforeAll(async () => {
    const fake = {
      services: async (...a: unknown[]) => (seen.push(["services", a]), [{ id: "google-calendar", name: "구글 캘린더", desc: "d", icon: "reserve", group: "schedule", groupLabel: "일정과 메일", connectable: true, connected: false }]),
      list: async (...a: unknown[]) => (seen.push(["list", a]), []),
      exchangeGoogle: async (...a: unknown[]) => (seen.push(["exchange", a]), { connection: { id: "c1", serviceId: "google-calendar", status: "connected", level: "read" } }),
      disconnect: async (...a: unknown[]) => void seen.push(["disconnect", a]),
    };
    @Module({ controllers: [ConnectorsController], providers: [{ provide: ConnectionsService, useValue: fake }, { provide: GOOGLE_OAUTH, useValue: {} }] })
    class TestModule {}
    app = await startApp({ imports: [TestModule, fakeSessionModule({ tok: authUser("u1", W) })] });
  });
  afterAll(async () => {
    await app.close();
  });

  it("세션이 없으면 401", async () => {
    for (const [m, p] of [["GET", "/services"], ["GET", "/connections"], ["POST", "/connections/google/exchange"], ["DELETE", "/connections/x"]] as const) {
      expect((await app.call(m, p)).status, m + " " + p).toBe(401);
    }
  });

  it("목록, 교환, 끊기는 서비스 값을 그대로 돌려주고 본문은 스키마로 검증한다", async () => {
    expect((await callRoute(app, API_ROUTES.servicesList, { token: "tok" })).status).toBe(200);
    expect((await callRoute(app, API_ROUTES.connectionsList, { token: "tok" })).data).toEqual({ connections: [] });
    const bad = await app.call("POST", "/connections/google/exchange", { token: "tok", body: { code: "c" } });
    expect(bad.status).toBe(400);
    const ok = await callRoute(app, API_ROUTES.connectionsGoogleExchange, { token: "tok", body: { code: "c", codeVerifier: "v", redirectUri: "r" } });
    expect(ok.status).toBe(200);
    expect(seen.find(([n]) => n === "exchange")?.[1]).toEqual(["u1", { code: "c", codeVerifier: "v", redirectUri: "r" }]);
    const del = await app.call("DELETE", "/connections/c1", { token: "tok" });
    expect(del.status).toBe(204);
    expect(seen.find(([n]) => n === "disconnect")?.[1]).toEqual(["u1", "c1"]);
  });
});
