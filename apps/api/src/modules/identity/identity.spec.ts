import { API_ROUTES, ErrorResponseSchema } from "@yongi/shared";
import type { Address } from "@yongi/shared";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { callRoute, startApp } from "../../../test/harness";
import type { TestApp } from "../../../test/harness";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertUser } from "../../../test/fixtures";
import { authUser, fakeSessionModule } from "../../../test/session";
import { DbModule } from "../../db/db.module";
import { IdentityModule } from "./identity.module";
import { IdentityRepository } from "./identity.repository";
import { DEFAULT_RESEND_COOLDOWN_SEC, IdentityService, toKycPayload } from "./identity.service";
import { MAROO_KYC, MarooKycError } from "./kyc-client";
import type { KycCookie, KycPayload, KycRequestResult, KycVerifyResult, MarooKycPort } from "./kyc-client";
import { FetchMarooKyc } from "./kyc-fetch";
import { MockMarooKyc } from "./kyc-mock";
import { KYC_SESSION_TTL_MS, KycSessions } from "./kyc-sessions";

// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2" as Address;
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const OTHER = "0x00000000000000000000000000000000000000c3" as Address;
const NOW = Date.UTC(2026, 11, 4);
const BODY = { name: "비밀이름", phone: "010-9876-5432", birth: "1990.01.02" };
const BODY_RAW_PHONE = { ...BODY, phone: "01098765432" };

/** 시험용 KYC: 쿠키는 로그인할 때마다 달라지고, 확인과 요청 결과는 시험이 정한다. */
class FakeKyc implements MarooKycPort {
  seq = 0;
  verifyResult: KycVerifyResult | Error = { kind: "pending" };
  requestResult: KycRequestResult | Error = { kind: "sent" };
  signinError: Error | null = null;
  readonly cookiesSeen: KycCookie[] = [];
  readonly payloads: KycPayload[] = [];
  async message(address: string): Promise<string> {
    return "siwe for " + address;
  }
  async signin(): Promise<KycCookie> {
    if (this.signinError) throw this.signinError;
    this.seq += 1;
    return "cookie-" + String(this.seq);
  }
  async request(cookie: KycCookie, payload: KycPayload): Promise<KycRequestResult> {
    this.cookiesSeen.push(cookie);
    this.payloads.push(payload);
    if (this.requestResult instanceof Error) throw this.requestResult;
    return this.requestResult;
  }
  async verify(cookie: KycCookie): Promise<KycVerifyResult> {
    this.cookiesSeen.push(cookie);
    if (this.verifyResult instanceof Error) throw this.verifyResult;
    return this.verifyResult;
  }
}

describe("IdentityService (KYC 가짜)", () => {
  let t: TestDb;
  let kyc: FakeKyc;
  let clockMs: number;
  let svc: IdentityService;
  let userA: string;
  let userB: string;
  const clock = { nowMs: () => clockMs };

  beforeAll(async () => {
    t = await createTestDb();
    userA = await insertUser(t.db);
    userB = await insertUser(t.db);
  });
  afterAll(async () => {
    await t.drop();
  });
  const fresh = () => {
    kyc = new FakeKyc();
    clockMs = NOW;
    svc = new IdentityService(new IdentityRepository(t.db), kyc, new KycSessions(clock), clock);
  };

  it("처음엔 인증 안 됨, start는 내 지갑 주소로 문장을 받는다", async () => {
    fresh();
    expect(await svc.status(userA)).toEqual({ verified: false });
    expect(await svc.start(WALLET)).toEqual({ message: "siwe for " + WALLET });
  });

  it("signin: 내 주소가 없는 문장은 거절 (KYC를 부르지 않는다)", async () => {
    fresh();
    await expect(svc.signin(userA, WALLET, "siwe for " + OTHER, "0xsig")).rejects.toMatchObject({ code: "VALIDATION", field: "message" });
    expect(kyc.seq).toBe(0);
  });

  it("signin 거절은 VALIDATION(signature), 닿지 않으면 SERVICE_UNAVAILABLE", async () => {
    fresh();
    kyc.signinError = new MarooKycError("rejected", "x");
    await expect(svc.signin(userA, WALLET, "siwe for " + WALLET, "0xsig")).rejects.toMatchObject({ code: "VALIDATION", field: "signature" });
    kyc.signinError = new MarooKycError("unavailable", "x");
    await expect(svc.signin(userA, WALLET, "siwe for " + WALLET, "0xsig")).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
  });

  it("로그인 없이 request는 signin 요청, complete는 expired", async () => {
    fresh();
    expect(await svc.request(userA, BODY)).toEqual({ status: "signin" });
    expect(await svc.complete(userA)).toEqual({ status: "expired" });
  });

  it("request: sent는 기본 30초, KYC가 알려 주면 그 값, 전화번호는 010-0000-0000 모양으로 보낸다", async () => {
    fresh();
    await svc.signin(userA, WALLET, "siwe for " + WALLET, "0xsig");
    expect(await svc.request(userA, BODY_RAW_PHONE)).toEqual({ status: "sent", resendCooldownSec: DEFAULT_RESEND_COOLDOWN_SEC });
    expect(kyc.payloads[0]).toEqual({ name: "비밀이름", phone: "010-9876-5432", birthdate: "1990.01.02" });
    kyc.requestResult = { kind: "sent", resendCooldownSec: 45 };
    expect(await svc.request(userA, BODY)).toEqual({ status: "sent", resendCooldownSec: 45 });
  });

  it("request: 이미 인증은 taken(주소), 거절은 VALIDATION, 로그인 잃음은 signin", async () => {
    fresh();
    await svc.signin(userA, WALLET, "siwe for " + WALLET, "0xsig");
    kyc.requestResult = { kind: "taken", address: OTHER };
    expect(await svc.request(userA, BODY)).toEqual({ status: "taken", address: OTHER });
    kyc.requestResult = new MarooKycError("rejected", "x");
    await expect(svc.request(userA, BODY)).rejects.toMatchObject({ code: "VALIDATION" });
    kyc.requestResult = new MarooKycError("unavailable", "x");
    await expect(svc.request(userA, BODY)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    kyc.requestResult = new MarooKycError("unauthorized", "x");
    expect(await svc.request(userA, BODY)).toEqual({ status: "signin" });
    expect(await svc.complete(userA)).toEqual({ status: "expired" });
  });

  it("request: 미래 생년월일은 VALIDATION(birth)", async () => {
    fresh();
    await svc.signin(userA, WALLET, "siwe for " + WALLET, "0xsig");
    await expect(svc.request(userA, { ...BODY, birth: "2026.12.05" })).rejects.toMatchObject({ code: "VALIDATION", field: "birth" });
    expect(kyc.payloads).toHaveLength(0);
  });

  it("complete 매핑: pending, taken, expired, 닿지 않음, 로그인 잃음 (verified 아니면 행을 남기지 않는다)", async () => {
    fresh();
    await svc.signin(userA, WALLET, "siwe for " + WALLET, "0xsig");
    expect(await svc.complete(userA)).toEqual({ status: "pending" });
    kyc.verifyResult = { kind: "taken", address: OTHER };
    expect(await svc.complete(userA)).toEqual({ status: "taken", address: OTHER });
    kyc.verifyResult = { kind: "expired" };
    expect(await svc.complete(userA)).toEqual({ status: "expired" });
    kyc.verifyResult = new MarooKycError("unavailable", "x");
    await expect(svc.complete(userA)).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE" });
    kyc.verifyResult = new MarooKycError("unauthorized", "x");
    expect(await svc.complete(userA)).toEqual({ status: "expired" });
    expect(await svc.complete(userA)).toEqual({ status: "expired" });
    expect(await svc.status(userA)).toEqual({ verified: false });
  });

  it("complete verified: 기록하고 로그인 기억을 지운다", async () => {
    fresh();
    await svc.signin(userB, WALLET, "siwe for " + WALLET, "0xsig");
    kyc.verifyResult = { kind: "verified" };
    expect(await svc.complete(userB)).toEqual({ status: "verified", identity: { verified: true, methodLabel: "카카오로 됨" } });
    expect(await svc.status(userB)).toEqual({ verified: true, methodLabel: "카카오로 됨" });
    expect(await svc.complete(userB)).toEqual({ status: "expired" });
  });

  it("KYC 쿠키는 사용자마다 따로, 시간이 지나면 잊는다", async () => {
    fresh();
    await svc.signin(userA, WALLET, "siwe for " + WALLET, "0xsig");
    await svc.signin(userB, WALLET, "siwe for " + WALLET, "0xsig");
    await svc.complete(userA);
    await svc.complete(userB);
    expect(kyc.cookiesSeen).toEqual(["cookie-1", "cookie-2"]);
    clockMs += KYC_SESSION_TTL_MS;
    expect(await svc.complete(userA)).toEqual({ status: "expired" });
  });

  it("account.deleted: 그 사용자의 행과 KYC 로그인을 지운다", async () => {
    fresh();
    await svc.signin(userB, WALLET, "siwe for " + WALLET, "0xsig");
    kyc.verifyResult = { kind: "verified" };
    await svc.complete(userB);
    await svc.signin(userA, WALLET, "siwe for " + WALLET, "0xsig");
    await svc.onAccountDeleted({ userId: userB });
    expect((await svc.status(userB)).verified).toBe(false);
    expect(await svc.complete(userA)).toMatchObject({ status: "verified" });
  });

  it("이름, 전화번호, 생년월일은 로그와 오류 글에 나오지 않는다", async () => {
    fresh();
    const spies = [vi.spyOn(console, "log"), vi.spyOn(console, "warn"), vi.spyOn(console, "error"), vi.spyOn(console, "info"), vi.spyOn(console, "debug")];
    const errors: string[] = [];
    await svc.signin(userA, WALLET, "siwe for " + WALLET, "0xsig");
    for (const result of [new MarooKycError("rejected", "x"), new MarooKycError("unavailable", "x")]) {
      kyc.requestResult = result;
      await svc.request(userA, BODY).catch((e: Error) => errors.push(e.message + JSON.stringify(e)));
    }
    await svc.request(userA, { ...BODY, birth: "2999.01.01" }).catch((e: Error) => errors.push(e.message + JSON.stringify(e)));
    const all = errors.join("\n") + spies.map((s) => JSON.stringify(s.mock.calls)).join("\n");
    for (const secret of ["비밀이름", "9876", "1990.01.02", "1990"]) expect(all).not.toContain(secret);
    expect(errors).toHaveLength(3);
    spies.forEach((s) => s.mockRestore());
  });

  it("toKycPayload는 숫자만 모아 하이픈을 맞춘다", () => {
    expect(toKycPayload(BODY_RAW_PHONE).phone).toBe("010-9876-5432");
  });
});

describe("목 KYC", () => {
  it("로그인마다 다른 쿠키, 요청은 받고 확인은 바로 인증됨", async () => {
    const m = new MockMarooKyc();
    const a = await m.signin({ message: "m", signature: "s" });
    expect(a).not.toBe(await m.signin({ message: "m", signature: "s" }));
    expect(await m.request(a, { name: "n", phone: "p", birthdate: "b" })).toEqual({ kind: "sent" });
    expect(await m.verify(a)).toEqual({ kind: "verified" });
  });
});

describe("FetchMarooKyc (fetch 가짜, 실제 서버를 부르지 않는다)", () => {
  type Reply = { status: number; body?: unknown; cookies?: string[] };
  const make = (reply: Reply | Error) => {
    const calls: { url: string; init: RequestInit }[] = [];
    const doFetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init: init ?? {} });
      if (reply instanceof Error) throw reply;
      const headers = new Headers();
      for (const c of reply.cookies ?? []) headers.append("set-cookie", c);
      return new Response(reply.body === undefined ? null : JSON.stringify(reply.body), { status: reply.status, headers });
    }) as typeof fetch;
    return { kyc: new FetchMarooKyc("https://kyc.example/", doFetch), calls };
  };

  it("message와 signin: 경로, 본문, 쿠키 이름=값만 모은다", async () => {
    const m = make({ status: 200, body: { message: "SIWE" } });
    expect(await m.kyc.message(WALLET)).toBe("SIWE");
    expect(m.calls[0]?.url).toBe("https://kyc.example/api/v1/auth/message");
    expect(JSON.parse(String(m.calls[0]?.init.body))).toEqual({ address: WALLET });
    const s = make({ status: 200, body: {}, cookies: ["sid=abc; Path=/; HttpOnly", "x=1; Secure"] });
    expect(await s.kyc.signin({ message: "m", signature: "g" })).toBe("sid=abc; x=1");
    expect(s.calls[0]?.url).toBe("https://kyc.example/api/v1/auth/signin");
    await expect(make({ status: 200, body: {} }).kyc.signin({ message: "m", signature: "g" })).rejects.toMatchObject({ kind: "unavailable" });
    await expect(make({ status: 400 }).kyc.signin({ message: "m", signature: "g" })).rejects.toMatchObject({ kind: "rejected" });
  });

  it("request: 쿠키를 싣고 본문은 name, phone, birthdate, 이미 인증은 taken", async () => {
    const ok = make({ status: 200, body: {} });
    expect(await ok.kyc.request("sid=abc", { name: "n", phone: "p", birthdate: "b" })).toEqual({ kind: "sent" });
    expect((ok.calls[0]?.init.headers as Record<string, string>)["cookie"]).toBe("sid=abc");
    expect(JSON.parse(String(ok.calls[0]?.init.body))).toEqual({ name: "n", phone: "p", birthdate: "b" });
    const taken = make({ status: 409, body: { error: { code: "KYC_ALREADY_COMPLETED", existingAddress: OTHER } } });
    expect(await taken.kyc.request("c", { name: "n", phone: "p", birthdate: "b" })).toEqual({ kind: "taken", address: OTHER });
    await expect(make({ status: 400, body: { code: "X" } }).kyc.request("c", { name: "n", phone: "p", birthdate: "b" })).rejects.toMatchObject({ kind: "rejected" });
    await expect(make({ status: 401 }).kyc.request("c", { name: "n", phone: "p", birthdate: "b" })).rejects.toMatchObject({ kind: "unauthorized" });
  });

  it("verify 매핑: 2xx verified, 아직 뜻이면 pending, 아는 코드, 모르는 오류는 pending, 5xx와 끊김은 unavailable", async () => {
    expect(await make({ status: 200, body: { success: true } }).kyc.verify("c")).toEqual({ kind: "verified" });
    expect(await make({ status: 200 }).kyc.verify("c")).toEqual({ kind: "verified" });
    expect(await make({ status: 200, body: { status: "PENDING" } }).kyc.verify("c")).toEqual({ kind: "pending" });
    expect(await make({ status: 200, body: { verified: false } }).kyc.verify("c")).toEqual({ kind: "pending" });
    expect(await make({ status: 400, body: { code: "KYC_ALREADY_COMPLETED", existingAddress: OTHER } }).kyc.verify("c")).toEqual({ kind: "taken", address: OTHER });
    expect(await make({ status: 400, body: { error: { code: "KYC_NOT_IN_PROGRESS" } } }).kyc.verify("c")).toEqual({ kind: "expired" });
    expect(await make({ status: 400, body: { code: "SOMETHING_NEW" } }).kyc.verify("c")).toEqual({ kind: "pending" });
    expect(await make({ status: 409 }).kyc.verify("c")).toEqual({ kind: "pending" });
    await expect(make({ status: 401 }).kyc.verify("c")).rejects.toMatchObject({ kind: "unauthorized" });
    await expect(make({ status: 503 }).kyc.verify("c")).rejects.toMatchObject({ kind: "unavailable" });
    await expect(make(new Error("boom 비밀")).kyc.verify("c")).rejects.toMatchObject({ kind: "unavailable", message: "KYC 서버에 닿지 않았다" });
  });
});

describe("identity 컨트롤러 (통합)", () => {
  let t: TestDb;
  let app: TestApp;
  let kyc: FakeKyc;
  let userId: string;
  beforeAll(async () => {
    t = await createTestDb();
    userId = await insertUser(t.db);
    kyc = new FakeKyc();
    app = await startApp(
      { imports: [DbModule, fakeSessionModule({ tok: authUser(userId, WALLET) }), IdentityModule], config: { databaseUrl: t.url } },
      (b) => b.overrideProvider(MAROO_KYC).useValue(kyc),
    );
  });
  afterAll(async () => {
    await app.close();
    await t.drop();
  });

  it("세션이 없으면 401", async () => {
    for (const path of ["/identity/start", "/identity/signin", "/identity/request", "/identity/complete"]) {
      expect((await app.call("POST", path)).status).toBe(401);
    }
  });

  it("start, signin, request, complete 한 바퀴 (응답이 경로 스키마를 통과)", async () => {
    const start = await callRoute(app, API_ROUTES.identityStart, { token: "tok" });
    expect(start.data.message).toBe("siwe for " + WALLET);
    await callRoute(app, API_ROUTES.identitySignin, { token: "tok", body: { message: start.data.message, signature: "0xsig" } });
    const req = await callRoute(app, API_ROUTES.identityRequest, { token: "tok", body: BODY });
    expect(req.data).toEqual({ status: "sent", resendCooldownSec: 30 });
    const pending = await callRoute(app, API_ROUTES.identityComplete, { token: "tok" });
    expect(pending.data).toEqual({ status: "pending" });
    kyc.verifyResult = { kind: "verified" };
    const done = await callRoute(app, API_ROUTES.identityComplete, { token: "tok" });
    expect(done.data).toEqual({ status: "verified", identity: { verified: true, methodLabel: "카카오로 됨" } });
    expect((await app.app.get(IdentityService).status(userId)).verified).toBe(true);
  });

  it("틀린 입력은 VALIDATION 400 (field만, 입력값은 글에 없다)", async () => {
    const r = await app.call("POST", "/identity/request", { token: "tok", body: { ...BODY, phone: "010-12" } });
    expect(r.status).toBe(400);
    const err = ErrorResponseSchema.parse(r.json).error;
    expect(err.code).toBe("VALIDATION");
    expect(err.field).toBe("phone");
    expect(JSON.stringify(r.json)).not.toContain("010-12");
  });

  it("account.deleted 사건은 이벤트 이미터로 받는다", async () => {
    await app.app.get(EventEmitter2).emitAsync("account.deleted", { userId });
    expect((await app.app.get(IdentityService).status(userId)).verified).toBe(false);
  });
});
