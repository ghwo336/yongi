import { Logger } from "@nestjs/common";
import { AppError } from "@yongi/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { testConfig } from "../../../test/config";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { decryptText, encryptText } from "../../common/crypto";
import { connections } from "../../db/schema";
import { ConnectionsRepository } from "./connections.repository";
import { ConnectionUnusableError, ConnectionsService } from "./connections.service";
import { FetchGoogleOAuth, GoogleOAuthError } from "./google-oauth";
import type { GoogleOAuthPort, GoogleRefreshed, GoogleTokens } from "./google-oauth";

const KEY = "test-connection-key";
const READ_SCOPE = "https://www.googleapis.com/auth/calendar.events.readonly";
const NOW = Date.UTC(2026, 11, 7, 3, 0, 0);

class FakeOAuth implements GoogleOAuthPort {
  refreshes: Array<Record<string, string>> = [];
  next: GoogleRefreshed | GoogleOAuthError = { accessToken: "acc-new", expiresInSec: 3600 };
  async exchange(): Promise<GoogleTokens> {
    throw new Error("쓰지 않는다");
  }
  async refresh(args: Record<string, string>): Promise<GoogleRefreshed> {
    this.refreshes.push(args);
    if (this.next instanceof GoogleOAuthError) throw this.next;
    return this.next;
  }
  async revoke(): Promise<boolean> {
    return true;
  }
}

describe("저장된 구글 연결 꺼내기 withConnection (실제 Postgres, 구글은 가짜 포트)", () => {
  let t: TestDb;
  let oauth: FakeOAuth;
  let userId: string;
  let now = NOW;
  const make = (google: { clientId: string; clientSecret?: string; tokenKey: string } | null = { clientId: "cid", clientSecret: "csecret", tokenKey: KEY }): ConnectionsService =>
    new ConnectionsService(new ConnectionsRepository(t.db), oauth, testConfig(google === null ? {} : { google }), { nowMs: () => now } as never);

  async function seed(o: { expiresInMs?: number; refreshToken?: string | null; status?: string; accessToken?: string } = {}): Promise<string> {
    const tokens = { accessToken: o.accessToken ?? "acc-old", ...(o.refreshToken === null ? {} : { refreshToken: o.refreshToken ?? "ref-1" }) };
    const [row] = await t.db
      .insert(connections)
      .values({ id: "00000000-0000-4000-8000-000000000001", userId, provider: "google-calendar", scopes: [READ_SCOPE, "openid"], tokenEnc: encryptText(KEY, JSON.stringify(tokens)), keyVersion: "v1", status: o.status ?? "connected", expiresAt: new Date(now + (o.expiresInMs ?? 3600_000)) })
      .returning();
    return row?.id ?? "";
  }
  const rowOf = async (id: string) => (await t.db.select().from(connections).where(eq(connections.id, id)))[0];

  beforeAll(async () => {
    t = await createTestDb();
  });
  afterAll(async () => {
    await t.drop();
  });
  beforeEach(async () => {
    oauth = new FakeOAuth();
    now = NOW;
    await t.db.delete(connections);
    userId = await insertUser(t.db);
  });

  it("아직 유효한 토큰이면 구글을 부르지 않고 풀어서 ctx.connection 모양으로 준다", async () => {
    const id = await seed();
    const seen = await make().withConnection(userId, async (h) => h);
    expect(seen).toEqual({ connectionId: id, serviceId: "google-calendar", accessToken: "acc-old", expiresAtMs: NOW + 3600_000, scopes: [READ_SCOPE, "openid"] });
    expect(oauth.refreshes).toEqual([]);
  });

  it("연결이 없으면 not_connected, 만료 표시면 expired (구글을 부르지 않고 fn도 부르지 않는다)", async () => {
    const fn = vi.fn();
    await expect(make().withConnection(userId, fn)).rejects.toMatchObject({ reason: "not_connected" });
    await seed({ status: "expired" });
    await expect(make().withConnection(userId, fn)).rejects.toBeInstanceOf(ConnectionUnusableError);
    await expect(make().withConnection(userId, fn)).rejects.toMatchObject({ reason: "expired" });
    expect(fn).not.toHaveBeenCalled();
    expect(oauth.refreshes).toEqual([]);
  });

  it("다른 사용자의 연결은 보이지 않는다", async () => {
    await seed();
    const other = await insertUser(t.db);
    await expect(make().withConnection(other, async (h) => h)).rejects.toMatchObject({ reason: "not_connected" });
  });

  it("구글 설정이 없으면 SERVICE_UNAVAILABLE", async () => {
    await expect(make(null).withConnection(userId, async (h) => h)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("만료됐거나 1분 안에 끝나면 갱신 토큰으로 새로 받아 암호화해 저장하고 새 토큰을 준다 (같은 클라이언트 ID, 시크릿은 있을 때만)", async () => {
    const id = await seed({ expiresInMs: 30_000 });
    const got = await make().withConnection(userId, async (h) => h);
    expect(got.accessToken).toBe("acc-new");
    expect(got.expiresAtMs).toBe(NOW + 3600_000);
    expect(oauth.refreshes).toEqual([{ refreshToken: "ref-1", clientId: "cid", clientSecret: "csecret" }]);
    const row = await rowOf(id);
    expect(row?.status).toBe("connected");
    expect(row?.expiresAt?.getTime()).toBe(NOW + 3600_000);
    expect(row?.tokenEnc).not.toContain("acc-new");
    expect(JSON.parse(decryptText(KEY, row?.tokenEnc ?? ""))).toEqual({ accessToken: "acc-new", refreshToken: "ref-1" });
    // 이제 유효하니 다시 갱신하지 않는다
    await make().withConnection(userId, async (h) => h);
    expect(oauth.refreshes).toHaveLength(1);
  });

  it("시크릿이 없는 설치형 설정이면 시크릿 칸 없이 갱신한다", async () => {
    await seed({ expiresInMs: -1000 });
    await make({ clientId: "ios", tokenKey: KEY }).withConnection(userId, async (h) => h);
    expect(oauth.refreshes[0]).toEqual({ refreshToken: "ref-1", clientId: "ios" });
  });

  it("구글이 새 갱신 토큰을 같이 주면 그것을 저장한다", async () => {
    const id = await seed({ expiresInMs: -1000 });
    oauth.next = { accessToken: "acc-new", refreshToken: "ref-2", expiresInSec: 60 };
    await make().withConnection(userId, async (h) => h);
    expect(JSON.parse(decryptText(KEY, (await rowOf(id))?.tokenEnc ?? ""))).toEqual({ accessToken: "acc-new", refreshToken: "ref-2" });
  });

  it("갱신 토큰이 거절되면(invalid_grant) 연결을 expired로 두고 expired를 던진다. 다음에는 구글을 부르지 않는다", async () => {
    const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const id = await seed({ expiresInMs: -1000 });
    oauth.next = new GoogleOAuthError("rejected", "invalid_grant");
    await expect(make().withConnection(userId, async (h) => h)).rejects.toMatchObject({ reason: "expired" });
    expect((await rowOf(id))?.status).toBe("expired");
    await expect(make().withConnection(userId, async (h) => h)).rejects.toMatchObject({ reason: "expired" });
    expect(oauth.refreshes).toHaveLength(1);
    for (const call of warn.mock.calls) expect(String(call[0])).not.toMatch(/ref-1|acc-old/);
    warn.mockRestore();
  });

  it("갱신 요청이 거절되어도 invalid_grant가 아니면 연결을 끊지 않는다 (invalid_request 등 4xx, 읽을 수 없는 본문은 설정 문제: SERVICE_UNAVAILABLE, 상태는 connected)", async () => {
    const log = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const id = await seed({ expiresInMs: -1000 });
    const svc = new ConnectionsService(new ConnectionsRepository(t.db), new FetchGoogleOAuth(), testConfig({ google: { clientId: "cid", tokenKey: KEY } }), { nowMs: () => now } as never);
    const respond = (status: number, body: unknown): void => {
      vi.stubGlobal("fetch", async () => ({ status, ok: status < 300, json: async () => { if (body === undefined) throw new Error("not json"); return body; } }));
    };
    for (const [status, body] of [[400, { error: "invalid_request" }], [400, { error: "unsupported_grant_type" }], [400, { error: "invalid_client" }], [401, { error: "unauthorized_client" }], [400, undefined], [403, {}]] as const) {
      respond(status, body);
      await expect(svc.withConnection(userId, async (h) => h)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
      expect((await rowOf(id))?.status).toBe("connected");
    }
    for (const call of log.mock.calls) expect(String(call[0])).not.toMatch(/ref-1|acc-old/);
    // invalid_grant만 연결을 끊는다
    respond(400, { error: "invalid_grant", error_description: "Token has been expired or revoked." });
    await expect(svc.withConnection(userId, async (h) => h)).rejects.toMatchObject({ reason: "expired" });
    expect((await rowOf(id))?.status).toBe("expired");
    vi.unstubAllGlobals();
    log.mockRestore();
  });

  it("갱신이 거절됐는데 그 사이 다른 요청이 이미 갱신했다면(토큰 칸이 바뀜) 새 토큰으로 한 번 다시 한다. expired로 두지 않는다", async () => {
    const id = await seed({ expiresInMs: -1000 });
    const other = encryptText(KEY, JSON.stringify({ accessToken: "acc-by-other", refreshToken: "ref-rotated" }));
    oauth.refresh = async (args) => {
      oauth.refreshes.push(args);
      // 우리 요청이 구글에 가 있는 동안 다른 요청이 갱신을 끝내 행을 바꿨다 (옛 갱신 토큰은 회전으로 죽었다)
      await t.db.update(connections).set({ tokenEnc: other, expiresAt: new Date(NOW + 3000_000), status: "connected" }).where(eq(connections.id, id));
      throw new GoogleOAuthError("rejected", "invalid_grant");
    };
    const got = await make().withConnection(userId, async (h) => h);
    expect(got.accessToken).toBe("acc-by-other");
    expect((await rowOf(id))?.status).toBe("connected");
    expect(oauth.refreshes).toHaveLength(1);
  });

  it("갱신 토큰이 없는 만료 연결은 expired", async () => {
    const id = await seed({ expiresInMs: -1000, refreshToken: null });
    await expect(make().withConnection(userId, async (h) => h)).rejects.toMatchObject({ reason: "expired" });
    expect((await rowOf(id))?.status).toBe("expired");
    expect(oauth.refreshes).toEqual([]);
  });

  it("구글에 닿지 못하면 SERVICE_UNAVAILABLE이고 연결은 그대로 둔다 (설정 불일치는 로그만)", async () => {
    const log = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    const id = await seed({ expiresInMs: -1000 });
    for (const kind of ["unavailable", "misconfigured"] as const) {
      oauth.next = new GoogleOAuthError(kind, "x");
      await expect(make().withConnection(userId, async (h) => h)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    }
    expect((await rowOf(id))?.status).toBe("connected");
    log.mockRestore();
  });

  it("fn이 CONNECTION_EXPIRED로 실패하면 (아직 유효해 보이던 토큰을 구글이 거절) 한 번만 강제로 갱신해 다시 한다", async () => {
    await seed();
    const tokens: string[] = [];
    const out = await make().withConnection(userId, async (h) => {
      tokens.push(h.accessToken);
      if (tokens.length === 1) throw new AppError("CONNECTION_EXPIRED", "x");
      return "ok";
    });
    expect(out).toBe("ok");
    expect(tokens).toEqual(["acc-old", "acc-new"]);
    expect(oauth.refreshes).toHaveLength(1);
  });

  it("새 토큰도 거절당하면 expired로 두고 더 시도하지 않는다. 다른 오류는 연결을 건드리지 않는다", async () => {
    const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const id = await seed();
    const fn = vi.fn(async () => {
      throw new AppError("CONNECTION_EXPIRED", "x");
    });
    await expect(make().withConnection(userId, fn)).rejects.toMatchObject({ reason: "expired" });
    expect(fn).toHaveBeenCalledTimes(2);
    expect((await rowOf(id))?.status).toBe("expired");
    await t.db.delete(connections);
    const id2 = await seed();
    await expect(make().withConnection(userId, async () => { throw new AppError("SERVICE_UNAVAILABLE", "x"); })).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    expect((await rowOf(id2))?.status).toBe("connected");
    expect(oauth.refreshes).toHaveLength(1);
    warn.mockRestore();
  });

  it("토큰을 못 풀면(키가 다름) INTERNAL, 토큰은 로그에 없다", async () => {
    const log = vi.spyOn(Logger.prototype, "error").mockImplementation(() => undefined);
    await seed();
    await expect(make({ clientId: "cid", tokenKey: "other-key" }).withConnection(userId, async (h) => h)).rejects.toMatchObject({ code: "INTERNAL" });
    for (const call of log.mock.calls) expect(String(call[0])).not.toMatch(/acc-old|ref-1/);
    log.mockRestore();
  });
});
