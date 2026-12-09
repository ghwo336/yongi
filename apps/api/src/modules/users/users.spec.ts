import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { API_ROUTES, ErrorResponseSchema, MeUserSchema } from "@yongi/shared";
import type { Address } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testConfig } from "../../../test/config";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { authUser, fakeSessionModule } from "../../../test/session";
import { DbModule } from "../../db/db.module";
import { AgentsService } from "../agents/agents.service";
import { IdentityService } from "../identity/identity.service";
import { USERS_RESTRICTED_METHODS } from "./users.access";
import { UsersModule } from "./users.module";
import { UsersRepository } from "./users.repository";
import { UsersService } from "./users.service";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000B2" as Address;
const agentView = { awake: false, wakeSteps: [{ id: "register", label: "신분증 만들기", state: "now" }] } as const;
const fakeAgents = { status: async () => agentView };
const fakeIdentity = { status: async () => ({ verified: false }) };

describe("UsersService (실제 Postgres)", () => {
  let t: TestDb;
  let svc: UsersService;
  beforeAll(async () => {
    t = await createTestDb();
    svc = new UsersService(new UsersRepository(t.db), fakeIdentity as unknown as IdentityService, fakeAgents as unknown as AgentsService, testConfig());
  });
  afterAll(async () => {
    await t.drop();
  });

  const signup = (address: Address = WALLET) => svc.create({ displayName: "0x0000…00b2", walletId: "w-1", walletAddress: address, tenantId: "tenant" });

  it("create: 처음이면 만들고, 같은 지갑 주소(대소문자 달라도)는 같은 사용자", async () => {
    const first = await signup();
    expect(first.created).toBe(true);
    expect(first.walletAddress).toBe(WALLET.toLowerCase());
    const again = await signup(WALLET.toLowerCase() as Address);
    expect(again).toMatchObject({ created: false, userId: first.userId });
    expect(await svc.walletOf(first.userId)).toBe(WALLET.toLowerCase());
  });

  it("파우치 앱 ID: 로그인 때 저장하고, 다시 로그인하면 바뀐 값으로 맞춘다 (없으면 undefined)", async () => {
    const address = "0x00000000000000000000000000000000000000e5" as Address; // verify-allow: R10 시험용 가짜 주소
    const made = await svc.create({ displayName: "x", walletId: "w-9", walletAddress: address, tenantId: "tenant" });
    expect(await svc.pouchiAppIdOf(made.userId)).toBeUndefined();
    await svc.create({ displayName: "x", walletId: "w-9", walletAddress: address, tenantId: "tenant", appId: "app-ios" });
    expect(await svc.pouchiAppIdOf(made.userId)).toBe("app-ios");
    await svc.create({ displayName: "x", walletId: "w-9", walletAddress: address, tenantId: "tenant", appId: "app-android" });
    expect(await svc.pouchiAppIdOf(made.userId)).toBe("app-android");
    const fresh = await svc.create({ displayName: "y", walletId: "w-10", walletAddress: "0x00000000000000000000000000000000000000e6" as Address, tenantId: "tenant", appId: "app-ios" }); // verify-allow: R10 시험용 가짜 주소
    expect(await svc.pouchiAppIdOf(fresh.userId)).toBe("app-ios");
  });

  it("동시에 같은 지갑으로 가입해도 사용자 하나", async () => {
    const other = "0x00000000000000000000000000000000000000c3" as Address; // verify-allow: R10 시험용 가짜 주소
    const results = await Promise.all(Array.from({ length: 5 }, () => signup(other)));
    expect(new Set(results.map((r) => r.userId)).size).toBe(1);
    expect(results.filter((r) => r.created)).toHaveLength(1);
    expect((await t.pool.query("select 1 from pouchi_accounts where wallet_address = $1", [other])).rowCount).toBe(1);
  });

  it("getMe: 처음에는 이름과 종이 없고 yongiNameForms도 없다, 인증과 깨우기 상태를 함께 준다", async () => {
    const { userId } = await signup();
    const me = await svc.getMe(userId);
    expect(me.user).toEqual({ displayName: "0x0000…00b2", verifyDeferred: false, wakeDeferred: false });
    expect(me.agent).toEqual(agentView);
    expect(me.identity).toEqual({ verified: false });
  });

  it("peerProfile: 용이 신분(agents)을 읽지 않는다 (체인 용이가 없는 사용자도 상대로 보인다)", async () => {
    const throwing = { status: async () => { throw new Error("용이가 없다"); } };
    const local = new UsersService(new UsersRepository(t.db), fakeIdentity as unknown as IdentityService, throwing as unknown as AgentsService, testConfig());
    const { userId } = await signup();
    await local.patchMe(userId, { yongiName: "별용이", species: "star" });
    expect(await local.peerProfile(userId)).toEqual({ yongiName: "별용이", species: "star", verified: false });
    await expect(local.getMe(userId)).rejects.toThrow("용이가 없다");
  });

  it("patchMe: 이름은 공백을 떼고 조사 붙인 이름을 만든다, 종과 나중에 표시도 바꾼다", async () => {
    const { userId } = await signup();
    const user = await svc.patchMe(userId, { yongiName: "  꽃용이  ", species: "flower", verifyDeferred: true, wakeDeferred: true });
    expect(user).toMatchObject({ yongiName: "꽃용이", species: "flower", verifyDeferred: true, wakeDeferred: true });
    expect(user.yongiNameForms).toEqual({ subject: "꽃용이가", topic: "꽃용이는", object: "꽃용이를" });
    expect(MeUserSchema.safeParse(user).success).toBe(true);
    await expect(svc.patchMe(userId, { yongiName: "   " })).rejects.toMatchObject({ code: "VALIDATION", field: "yongiName" });
    // 2~12자 (DR-65): 한 글자와 열세 글자는 거절, 경계(2, 12)는 통과
    await expect(svc.patchMe(userId, { yongiName: "꽃" })).rejects.toMatchObject({ code: "VALIDATION", field: "yongiName" });
    await expect(svc.patchMe(userId, { yongiName: "가".repeat(13) })).rejects.toMatchObject({ code: "VALIDATION", field: "yongiName" });
    expect((await svc.patchMe(userId, { yongiName: "가나" })).yongiName).toBe("가나");
    expect((await svc.patchMe(userId, { yongiName: "가".repeat(12) })).yongiName).toBe("가".repeat(12));
    await svc.patchMe(userId, { yongiName: "꽃용이" });
  });

  it("전화번호: 암호화해 저장하고 응답에는 끝 4자리만, 넘기기용 원문은 getPhoneForHandoff로만", async () => {
    const { userId } = await signup();
    expect(await svc.getPhoneForHandoff(userId)).toBeNull();
    const user = await svc.patchMe(userId, { phone: "+821012345678" });
    expect(user.phoneLast4).toBe("5678");
    expect(JSON.stringify(user)).not.toContain("1012345678");
    const stored = await t.pool.query("select phone_e164_enc from users where id = $1", [userId]);
    expect(stored.rows[0].phone_e164_enc).not.toContain("1012345678");
    expect(stored.rows[0].phone_e164_enc.startsWith("v1:")).toBe(true);
    expect(await svc.getPhoneForHandoff(userId)).toBe("+821012345678");
  });

  it("서버 멈춤 표시: 기본은 꺼짐, 켜고 끌 수 있다", async () => {
    const { userId } = await signup();
    expect(await svc.isServerPaused(userId)).toBe(false);
    await svc.setServerPaused(userId, true);
    expect(await svc.isServerPaused(userId)).toBe(true);
    await svc.setServerPaused(userId, false);
    expect(await svc.isServerPaused(userId)).toBe(false);
  });

  it("없는 사용자는 NOT_FOUND, remove는 사용자와 파우치 계정 행을 지운다", async () => {
    await expect(svc.get("00000000-0000-7000-8000-000000000000")).rejects.toMatchObject({ code: "NOT_FOUND" });
    const { userId } = await svc.create({ displayName: "x", walletId: "w-9", walletAddress: "0x00000000000000000000000000000000000000f9" as Address, tenantId: "t" }); // verify-allow: R10 시험용 가짜 주소
    await svc.remove(userId);
    expect((await t.pool.query("select 1 from users where id = $1", [userId])).rowCount).toBe(0);
    expect((await t.pool.query("select 1 from pouchi_accounts where user_id = $1", [userId])).rowCount).toBe(0);
  });
});

describe("users 컨트롤러 (통합)", () => {
  let t: TestDb;
  let app: TestApp;
  let userId: string;
  beforeAll(async () => {
    t = await createTestDb();
    const probe = new UsersService(new UsersRepository(t.db), fakeIdentity as unknown as IdentityService, fakeAgents as unknown as AgentsService, testConfig());
    userId = (await probe.create({ displayName: "나", walletId: "w", walletAddress: WALLET, tenantId: "t" })).userId;
    app = await startApp(
      { imports: [DbModule, fakeSessionModule({ tok: authUser(userId, WALLET) }), UsersModule], config: { databaseUrl: t.url } },
      (b) => b.overrideProvider(AgentsService).useValue(fakeAgents).overrideProvider(IdentityService).useValue(fakeIdentity),
    );
  });
  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it("세션이 없으면 401", async () => {
    expect((await app.call("GET", "/me")).status).toBe(401);
    expect((await app.call("PATCH", "/me", { body: {} })).status).toBe(401);
  });

  it("GET /me는 user, agent, identity (경로 스키마 통과)", async () => {
    const { data } = await callRoute(app, API_ROUTES.meGet, { token: "tok" });
    expect(data.user.displayName).toBe("나");
    expect(data.agent.awake).toBe(false);
    expect(data.identity.verified).toBe(false);
  });

  it("PATCH /me: 바뀐 user를 준다, 전화번호는 끝 4자리만", async () => {
    const { data } = await callRoute(app, API_ROUTES.mePatch, { token: "tok", body: { yongiName: "물용이", species: "water", phone: "+821098765432" } });
    expect(data.user).toMatchObject({ yongiName: "물용이", species: "water", phoneLast4: "5432" });
    const raw = await app.call("GET", "/me", { token: "tok" });
    expect(JSON.stringify(raw.json)).not.toContain("98765432");
  });

  it("틀린 입력은 VALIDATION 400과 칸 이름 (전화번호 형식, 종, 빈 이름)", async () => {
    const phone = await app.call("PATCH", "/me", { token: "tok", body: { phone: "010-1234-5678" } });
    expect(phone.status).toBe(400);
    expect(ErrorResponseSchema.parse(phone.json).error).toMatchObject({ code: "VALIDATION", field: "phone" });
    expect((await app.call("PATCH", "/me", { token: "tok", body: { species: "dragon" } })).status).toBe(400);
    expect((await app.call("PATCH", "/me", { token: "tok", body: { yongiName: "" } })).status).toBe(400);
    const blank = await app.call("PATCH", "/me", { token: "tok", body: { yongiName: "   " } });
    expect(ErrorResponseSchema.parse(blank.json).error.field).toBe("yongiName");
  });
});

describe("users 접근 목록", () => {
  const modulesDir = fileURLToPath(new URL("..", import.meta.url));

  function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const full = join(dir, name);
      if (statSync(full).isDirectory()) return sourceFiles(full);
      return full.endsWith(".ts") && !full.endsWith(".spec.ts") ? [full] : [];
    });
  }

  it("getPhoneForHandoff, setServerPaused, remove는 적힌 모듈만 부른다", () => {
    const violations: string[] = [];
    for (const file of sourceFiles(modulesDir)) {
      // modulesDir는 "/"로 끝난다 (fileURLToPath)
      const module = file.slice(modulesDir.length).split("/")[0] ?? "";
      if (module === "users") continue;
      const text = readFileSync(file, "utf8");
      for (const [method, allowed] of Object.entries(USERS_RESTRICTED_METHODS)) {
        // users 서비스를 거쳐 부르는 모양(`users.remove(`, `usersService.remove(` 등)만 본다
        const pattern = new RegExp("[uU]sers(?:Service)?\\s*\\.\\s*" + method + "\\s*\\(");
        if (pattern.test(text) && !(allowed as readonly string[]).includes(module)) violations.push(module + " -> " + method);
      }
    }
    expect(violations).toEqual([]);
  });
});
