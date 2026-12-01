import { Logger } from "@nestjs/common";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Hex } from "viem";
import { pouchiContract } from "../../../test/pouchi-contract";
import type { PouchiHarness } from "../../../test/pouchi-contract";
import { BRIDGE_HANDLE_PREFIX, decodeBridgeHandle, encodeBridgeHandle, peekEnvelope } from "./bridge-handle";
import type { PouchiSdkClient, RealPouchiSettings } from "./sdk-client";
import type { CompleteBridgeResult } from "./sdk-types";
import { SDK_MISSING_MESSAGE, loadSdk } from "./sdk-loader";
import { SdkPouchiAdapter } from "./sdk-pouchi.adapter";

// verify-allow: R5 시험용 가짜 앱 키 (비밀 아님)
const APP_KEY = "fake-app-key-for-tests";
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const ROUTER = "0x00000000000000000000000000000000000000a1" as const;
const APP_ID = "app.example.test";
const SECRET = "test-session-secret";
const SETTINGS: RealPouchiSettings = { tenantId: "tenant-x", appKey: APP_KEY, apiUrl: "https://pouchi.invalid", appIds: [APP_ID], appOrigin: "https://app.example.test", appName: "용이", environment: "sandbox" };
// SDK 파일 없이 시험하려고 같은 name을 가진 가짜 오류 (어댑터는 name으로 가른다)
class ServerWaasApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = "ServerWaasApiError";
  }
}
class ServerBridgeError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "ServerBridgeError";
  }
}
class ServerWaasBindingError extends Error {
  constructor(readonly field: string) {
    super(field);
    this.name = "ServerWaasBindingError";
  }
}
const HASH = ("0x" + "ab".repeat(32)) as Hex;

/** 네트워크 없이 파우치 서버 SDK 모양만 흉내 내는 가짜. 호출 기록을 남긴다. */
class FakeSdk implements PouchiSdkClient {
  calls = { create: [] as Parameters<PouchiSdkClient["createSignRequest"]>[0][], get: [] as string[], complete: [] as Parameters<PouchiSdkClient["completeBridgeResult"]>[0][] };
  requests = new Map<string, { status: "pending" | "approved" | "rejected" | "expired" | "failed"; expiresAt: number; transactionHash?: Hex; intent: string }>();
  failWith: Error | undefined;
  /** completeBridgeResult가 돌려줄 값을 바꾸고 싶을 때 */
  completeOverride: ((input: Parameters<PouchiSdkClient["completeBridgeResult"]>[0]) => CompleteBridgeResult) | undefined;
  private byKey = new Map<string, { sr: string; ti: string; expiresAt: number }>();
  /** 세션 핸들은 한 번만 교환된다 */
  private redeemed = new Set<string>();
  private seq = 0;

  constructor(private readonly clock: { now: number }) {}

  async createSignRequest(input: Parameters<PouchiSdkClient["createSignRequest"]>[0]): ReturnType<PouchiSdkClient["createSignRequest"]> {
    this.calls.create.push(input);
    if (this.failWith !== undefined) throw this.failWith;
    let made = this.byKey.get(input.idempotencyKey);
    if (made === undefined) {
      this.seq += 1;
      // 파우치의 만료는 초 단위로 온다고 보고 시험한다 (어댑터가 밀리초로 바꾼다)
      made = { sr: "sr-" + String(this.seq), ti: "ti-" + String(this.seq), expiresAt: Math.floor(this.clock.now / 1000) + 600 };
      this.byKey.set(input.idempotencyKey, made);
      this.requests.set(made.sr, { status: "pending", expiresAt: made.expiresAt, intent: made.ti });
    }
    return { request: { id: made.sr }, transferIntentId: made.ti, expiresAt: made.expiresAt };
  }

  async getSigningRequest(id: string): ReturnType<PouchiSdkClient["getSigningRequest"]> {
    this.calls.get.push(id);
    if (this.failWith !== undefined) throw this.failWith;
    const r = this.requests.get(id);
    if (r === undefined) throw new ServerWaasApiError(404, "NOT_FOUND", "no");
    return { request: { status: r.status, expiresAt: r.expiresAt, ...(r.transactionHash === undefined ? {} : { transactionHash: r.transactionHash }) } };
  }

  async completeBridgeResult(input: Parameters<PouchiSdkClient["completeBridgeResult"]>[0]): Promise<CompleteBridgeResult> {
    this.calls.complete.push(input);
    if (this.failWith !== undefined) throw this.failWith;
    if (this.completeOverride !== undefined) return this.completeOverride(input);
    if (this.redeemed.has(input.envelope)) throw new ServerWaasApiError(409, "HANDLE_ALREADY_REDEEMED", "used");
    const [, payload, sig] = input.envelope.split(".");
    if (sig !== "good") throw new ServerBridgeError("BRIDGE_ENVELOPE_INVALID");
    const claims = JSON.parse(Buffer.from(payload ?? "", "base64url").toString("utf8")) as { name?: string; intent?: string };
    const name = claims.name ?? "";
    if (name === "") throw new ServerBridgeError("BRIDGE_ENVELOPE_CONTEXT");
    this.redeemed.add(input.envelope);
    return okResult(input.flow, input.requestId, { walletId: "w-" + name, walletAddress: "0x" + "0".repeat(24) + Buffer.from(name).toString("hex").padStart(16, "0").slice(0, 16), intent: claims.intent ?? null });
  }
}

function okResult(flow: string, requestId: string, w: { walletId: string; walletAddress: string; intent: string | null; deviceStatus?: "registered" | "restore-required"; ownerVerified?: boolean; tenantId?: string; transactionHash?: string | null }): CompleteBridgeResult {
  const deviceStatus = w.deviceStatus ?? "registered";
  const claims = { v: 1, typ: "pouchi.bridge.result", iss: "i", aud: APP_ID, tenantId: SETTINGS.tenantId, requestId, flow, outcome: "success", walletAddress: w.walletAddress, deviceStatus, transactionHash: w.transactionHash ?? null, error: null, sessionHandle: "h", iat: 1, exp: 2 };
  return {
    ok: true,
    ownerVerified: w.ownerVerified ?? deviceStatus === "registered",
    claims: claims as never,
    wallet: { tenantId: w.tenantId ?? SETTINGS.tenantId, appId: APP_ID, requestId, flow, outcome: "success", walletId: w.walletId, walletAddress: w.walletAddress, deviceStatus, transactionHash: w.transactionHash ?? null, transferIntentId: w.intent, issuedAt: 1 } as never,
  };
}

function envelopeOf(claims: Record<string, unknown>, sig = "good"): string {
  return "h." + Buffer.from(JSON.stringify({ aud: APP_ID, ...claims }), "utf8").toString("base64url") + "." + sig;
}

type Rig = PouchiHarness & { port: SdkPouchiAdapter; sdk: FakeSdk; makeCalls: { n: number } };

function rig(): Rig {
  let counter = 0;
  const clock = { now: 1_800_000_000_000 };
  const sdk = new FakeSdk(clock);
  const makeCalls = { n: 0 };
  const port = new SdkPouchiAdapter(SETTINGS, async () => { makeCalls.n += 1; return sdk; }, () => clock.now, SECRET);
  const srOf = (requestId: string): string => (JSON.parse(Buffer.from(requestId.split(".")[1] ?? "", "base64url").toString("utf8")) as { s: string }).s;
  return {
    port,
    sdk,
    makeCalls,
    clock,
    oneTimeLogin: true,
    // 로그인할 때마다 새 핸들이다 (requestId가 다르다)
    loginValue: (name) => encodeBridgeHandle({ envelope: envelopeOf({ requestId: "b-" + name + "-" + String((counter += 1)), flow: "login", name }), codeVerifier: "v".repeat(43) }),
    emptyLoginValue: encodeBridgeHandle({ envelope: envelopeOf({ requestId: "b-x", flow: "login", name: "" }), codeVerifier: "v".repeat(43) }),
    approve(requestId, tx) {
      const r = sdk.requests.get(srOf(requestId));
      if (r !== undefined) { r.status = "approved"; r.transactionHash = tx; }
    },
    reject(requestId) {
      const r = sdk.requests.get(srOf(requestId));
      if (r !== undefined) r.status = "rejected";
    },
    resultHandleFor(requestId) {
      const body = JSON.parse(Buffer.from(requestId.split(".")[1] ?? "", "base64url").toString("utf8")) as { s: string; t: string };
      return encodeBridgeHandle({ envelope: envelopeOf({ requestId: "b-" + body.t, flow: "sign", name: "alice", intent: body.t }), codeVerifier: "v".repeat(43), requestId });
    },
  };
}

const REQ = { to: ROUTER, value: 9n * 10n ** 18n, data: "0x1234" as const, idempotencyKey: "errand-1", title: "결제", walletId: "wallet-1" };

describe("PouchiPort 계약 (실제 어댑터, 가짜 SDK)", () => {
  pouchiContract(rig);
});

describe("실제 어댑터: SDK 호출 모양", () => {
  it("서명 요청: 멱등 키는 errandRef 그대로, 금액은 10진 문자열, 지갑과 앱 값을 채운다", async () => {
    const r = rig();
    await r.port.createSignRequest(REQ);
    expect(r.sdk.calls.create).toEqual([
      { appId: APP_ID, walletId: "wallet-1", requester: { appName: "용이", origin: SETTINGS.appOrigin }, title: "결제", to: ROUTER, value: "9000000000000000000", data: "0x1234", idempotencyKey: "errand-1" },
    ]);
  });

  it("만료는 밀리초로 돌려준다 (파우치가 초를 줘도)", async () => {
    const r = rig();
    const { expiresAtMs } = await r.port.createSignRequest(REQ);
    expect(expiresAtMs).toBe((Math.floor(r.clock.now / 1000) + 600) * 1000);
  });

  it("지갑 id가 없으면 SDK를 부르지 않고 VALIDATION", async () => {
    const r = rig();
    await expect(r.port.createSignRequest({ ...REQ, walletId: undefined })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(r.port.createSignRequest({ ...REQ, data: "0xzz" as Hex })).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(r.port.createSignRequest({ ...REQ, value: -1n })).rejects.toMatchObject({ code: "VALIDATION" });
    expect(r.sdk.calls.create).toHaveLength(0);
    expect(r.makeCalls.n).toBe(0);
  });

  it("클라이언트는 처음 쓸 때 한 번만 만든다. 만들기에 실패하면 다음 호출이 새로 시도한다", async () => {
    const clock = { now: 1_800_000_000_000 };
    const sdk = new FakeSdk(clock);
    let n = 0;
    const port = new SdkPouchiAdapter(SETTINGS, async () => { n += 1; if (n === 1) throw new ServerWaasBindingError("environment"); return sdk; }, () => clock.now, SECRET);
    await expect(port.createSignRequest(REQ)).rejects.toMatchObject({ code: "INTERNAL" });
    await port.createSignRequest(REQ);
    await port.createSignRequest({ ...REQ, idempotencyKey: "errand-2" });
    expect(n).toBe(2);
  });
});

describe("실제 어댑터: 요청 id", () => {
  it("위조한 요청 id(남의 멱등 키로 바꿈, 표시 없음, 다른 서버 비밀)는 모른다고 답한다", async () => {
    const r = rig();
    const { requestId } = await r.port.createSignRequest(REQ);
    const body = JSON.parse(Buffer.from(requestId.split(".")[1] ?? "", "base64url").toString("utf8")) as Record<string, string>;
    const forgedBody = Buffer.from(JSON.stringify({ ...body, k: "errand-of-someone-else" }), "utf8").toString("base64url");
    const mark = requestId.split(".")[2] ?? "";
    for (const bad of ["p1." + forgedBody + "." + mark, "p1." + (requestId.split(".")[1] ?? ""), "sr-1", ""]) {
      await expect(r.port.getSigningRequest(bad)).rejects.toMatchObject({ code: "POUCHI_SUBMISSION_FAILED" });
    }
    const other = new SdkPouchiAdapter(SETTINGS, async () => r.sdk, () => r.clock.now, "another-session-secret");
    await expect(other.getSigningRequest(requestId)).rejects.toMatchObject({ code: "POUCHI_SUBMISSION_FAILED" });
    expect(r.sdk.calls.get).toHaveLength(0);
  });

  it("요청 id에 앱 키가 들어 있지 않다", async () => {
    const r = rig();
    const { requestId } = await r.port.createSignRequest(REQ);
    expect(requestId).not.toContain(APP_KEY);
    expect(Buffer.from(requestId.split(".")[1] ?? "", "base64url").toString("utf8")).not.toContain(APP_KEY);
  });
});

describe("실제 어댑터: 요청 id 표시 키 (M1)", () => {
  it("파우치 앱 키를 바꿔도 이미 낸 요청 id는 그대로 통한다. 서버 비밀이 다르면 통하지 않는다", async () => {
    const r = rig();
    const { requestId } = await r.port.createSignRequest(REQ);
    const rotated = new SdkPouchiAdapter({ ...SETTINGS, appKey: "rotated-fake-app-key" }, async () => r.sdk, () => r.clock.now, SECRET);
    expect(await rotated.getSigningRequest(requestId)).toMatchObject({ idempotencyKey: "errand-1" });
    const otherSecret = new SdkPouchiAdapter(SETTINGS, async () => r.sdk, () => r.clock.now, "another-session-secret");
    await expect(otherSecret.getSigningRequest(requestId)).rejects.toMatchObject({ code: "POUCHI_SUBMISSION_FAILED" });
  });
});

describe("실제 어댑터: 앱 ID가 둘일 때 (iOS 번들 ID, Android 패키지)", () => {
  function two() {
    const clock = { now: 1_800_000_000_000 };
    const sdk = new FakeSdk(clock);
    const port = new SdkPouchiAdapter({ ...SETTINGS, appIds: ["ios.example.test", APP_ID] }, async () => sdk, () => clock.now, SECRET);
    return { port, sdk };
  }

  it("로그인한 앱(봉투의 aud)을 쓰고 그 앱 ID를 돌려준다. 모르는 앱 ID의 봉투는 거절", async () => {
    const { port, sdk } = two();
    const mine = encodeBridgeHandle({ envelope: envelopeOf({ requestId: "b1", flow: "login", name: "a", aud: APP_ID }), codeVerifier: "v".repeat(43) });
    expect(await port.verifyLogin({ kind: "session_handle", value: mine })).toMatchObject({ appId: APP_ID });
    expect(sdk.calls.complete[0]?.appId).toBe(APP_ID);
    const foreign = encodeBridgeHandle({ envelope: envelopeOf({ requestId: "b2", flow: "login", name: "a", aud: "evil.example" }), codeVerifier: "v".repeat(43) });
    await expect(port.verifyLogin({ kind: "session_handle", value: foreign })).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
  });

  it("서명 요청은 넘긴 appId를 쓰고, 안 넘기면 첫 앱 ID, 등록 안 된 값은 VALIDATION", async () => {
    const { port, sdk } = two();
    await port.createSignRequest(REQ);
    await port.createSignRequest({ ...REQ, idempotencyKey: "e2", appId: APP_ID });
    expect(sdk.calls.create.map((c) => c.appId)).toEqual(["ios.example.test", APP_ID]);
    await expect(port.createSignRequest({ ...REQ, idempotencyKey: "e3", appId: "x.example" })).rejects.toMatchObject({ code: "VALIDATION" });
  });
});

describe("실제 어댑터: 서명 핸들은 한 번만 교환된다", () => {
  it("같은 핸들로 판정이 여러 번 불러도 SDK 교환은 한 번이고 요청 상태는 매번 다시 본다", async () => {
    const r = rig();
    const { requestId } = await r.port.createSignRequest(REQ);
    const handle = r.resultHandleFor(requestId);
    expect(await r.port.completeBridgeResult(handle)).toMatchObject({ status: "pending" });
    r.approve(requestId, HASH);
    expect(await r.port.completeBridgeResult(handle)).toMatchObject({ status: "approved", txHash: HASH });
    expect(r.sdk.calls.complete).toHaveLength(1);
  });

  it("SDK가 거절한 핸들은 기억하지 않는다 (다시 와도 SDK가 판단한다)", async () => {
    const r = rig();
    const { requestId } = await r.port.createSignRequest(REQ);
    const handle = r.resultHandleFor(requestId);
    r.sdk.failWith = new ServerWaasApiError(503, "UNAVAILABLE", "x");
    await expect(r.port.completeBridgeResult(handle)).rejects.toMatchObject({ code: "POUCHI_TIMEOUT" });
    r.sdk.failWith = undefined;
    expect(await r.port.completeBridgeResult(handle)).toMatchObject({ status: "pending" });
  });
});

describe("실제 어댑터: 요청 상태", () => {
  it("failed(승인 뒤 체인에서 실패)는 해시 없는 rejected, approved인데 해시가 없으면 해시 없이", async () => {
    const r = rig();
    const { requestId } = await r.port.createSignRequest(REQ);
    const sr = [...r.sdk.requests.keys()][0] ?? "";
    const stored = r.sdk.requests.get(sr);
    if (stored === undefined) throw new Error("no request");
    stored.status = "failed";
    stored.transactionHash = HASH;
    expect(await r.port.getSigningRequest(requestId)).toEqual({ status: "rejected", idempotencyKey: "errand-1" });
    stored.status = "approved";
    stored.transactionHash = undefined;
    expect(await r.port.getSigningRequest(requestId)).toEqual({ status: "approved", idempotencyKey: "errand-1" });
  });
});

describe("실제 어댑터: 로그인 확인", () => {
  it("접근 토큰 길은 지원하지 않는다 (SDK를 부르지 않는다)", async () => {
    const r = rig();
    await expect(r.port.verifyLogin({ kind: "access_token", value: r.loginValue("alice") })).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
    expect(r.sdk.calls.complete).toHaveLength(0);
  });

  it("SDK에 서버가 아는 값(앱 ID)과 봉투가 주장하는 requestId, flow를 넘기고, 주소는 소문자로", async () => {
    const r = rig();
    const out = await r.port.verifyLogin({ kind: "session_handle", value: r.loginValue("Alice") });
    expect(r.sdk.calls.complete[0]).toMatchObject({ appId: APP_ID, requestId: "b-Alice-1", flow: "login", codeVerifier: "v".repeat(43) });
    expect(out.walletAddress).toBe(out.walletAddress.toLowerCase());
    expect(out).toMatchObject({ walletId: "w-Alice", tenantId: SETTINGS.tenantId });
  });

  it("sign 봉투를 로그인에 내밀면 거절 (SDK를 부르지 않는다)", async () => {
    const r = rig();
    const value = encodeBridgeHandle({ envelope: envelopeOf({ requestId: "b", flow: "sign", name: "alice" }), codeVerifier: "v".repeat(43) });
    await expect(r.port.verifyLogin({ kind: "session_handle", value })).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
    expect(r.sdk.calls.complete).toHaveLength(0);
  });

  it("소유자 기기 확인이 안 됐거나(복원 필요), 실패한 결과, 다른 테넌트의 지갑이면 세션을 내지 않는다", async () => {
    const r = rig();
    const value = r.loginValue("alice");
    const addr = "0x" + "1".repeat(40);
    r.sdk.completeOverride = (i) => okResult(i.flow, i.requestId, { walletId: "w", walletAddress: addr, intent: null, deviceStatus: "restore-required" });
    await expect(r.port.verifyLogin({ kind: "session_handle", value })).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
    r.sdk.completeOverride = (i) => okResult(i.flow, i.requestId, { walletId: "w", walletAddress: addr, intent: null, tenantId: "other-tenant" });
    await expect(r.port.verifyLogin({ kind: "session_handle", value })).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
    r.sdk.completeOverride = () => ({ ok: false, claims: { outcome: "cancelled" } as never });
    await expect(r.port.verifyLogin({ kind: "session_handle", value })).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
  });

  it("SDK가 봉투를 거절하면(서명, 만료, 문맥) AUTH_REQUIRED", async () => {
    const r = rig();
    const forged = encodeBridgeHandle({ envelope: envelopeOf({ requestId: "b", flow: "login", name: "alice" }, "bad"), codeVerifier: "v".repeat(43) });
    await expect(r.port.verifyLogin({ kind: "session_handle", value: forged })).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
    r.sdk.failWith = new ServerBridgeError("BRIDGE_ENVELOPE_EXPIRED");
    await expect(r.port.verifyLogin({ kind: "session_handle", value: r.loginValue("alice") })).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
  });
});

describe("실제 어댑터: 서명 결과", () => {
  it("파우치가 교환한 의도 id가 이 요청의 것이 아니면 POUCHI_SUBMISSION_FAILED (남의 결과를 붙이지 못한다)", async () => {
    const r = rig();
    const mine = await r.port.createSignRequest(REQ);
    const handle = r.resultHandleFor(mine.requestId);
    r.sdk.completeOverride = (i) => okResult(i.flow, i.requestId, { walletId: "w", walletAddress: "0x" + "1".repeat(40), intent: "ti-of-another-request" });
    await expect(r.port.completeBridgeResult(handle)).rejects.toMatchObject({ code: "POUCHI_SUBMISSION_FAILED" });
  });

  it("login 봉투나 요청 id 없는 핸들은 SDK를 부르지 않고 거절", async () => {
    const r = rig();
    const mine = await r.port.createSignRequest(REQ);
    const login = encodeBridgeHandle({ envelope: envelopeOf({ requestId: "b", flow: "login", name: "a" }), codeVerifier: "v".repeat(43), requestId: mine.requestId });
    const noId = encodeBridgeHandle({ envelope: envelopeOf({ requestId: "b", flow: "sign", name: "a" }), codeVerifier: "v".repeat(43) });
    for (const h of [login, noId]) await expect(r.port.completeBridgeResult(h)).rejects.toMatchObject({ code: "POUCHI_SUBMISSION_FAILED" });
    expect(r.sdk.calls.complete).toHaveLength(0);
  });

  it("창을 닫은 결과(ok가 거짓)여도 요청 상태는 파우치에 물어 답한다", async () => {
    const r = rig();
    const mine = await r.port.createSignRequest(REQ);
    r.sdk.completeOverride = () => ({ ok: false, claims: { outcome: "cancelled" } as never });
    expect(await r.port.completeBridgeResult(r.resultHandleFor(mine.requestId))).toMatchObject({ requestId: mine.requestId, status: "pending", idempotencyKey: "errand-1" });
  });

  it("요청이 아직 approved가 아니면 봉투의 해시를 내밀지 않는다", async () => {
    const r = rig();
    const mine = await r.port.createSignRequest(REQ);
    r.sdk.completeOverride = (i) => okResult(i.flow, i.requestId, { walletId: "w", walletAddress: "0x" + "1".repeat(40), intent: "ti-1", transactionHash: HASH });
    const out = await r.port.completeBridgeResult(r.resultHandleFor(mine.requestId));
    expect(out.status).toBe("pending");
    expect(out.txHash).toBeUndefined();
  });
});

describe("실제 어댑터: 오류를 POUCHI_* 코드로", () => {
  const cases: Array<[string, Error, string]> = [
    ["스폰서 한도", new ServerWaasApiError(402, "SPONSORSHIP_BUDGET_EXCEEDED", "x"), "POUCHI_SPONSORSHIP_EXHAUSTED"],
    ["앞선 서명 진행 중", new ServerWaasApiError(409, "OWNER_SIGNING_IN_PROGRESS", "x"), "POUCHI_BUSY"],
    ["429", new ServerWaasApiError(429, "RATE_LIMITED", "x"), "POUCHI_BUSY"],
    ["서버 키 거절", new ServerWaasApiError(401, "UNAUTHORIZED", "x"), "INTERNAL"],
    ["5xx", new ServerWaasApiError(503, "UNAVAILABLE", "x"), "POUCHI_TIMEOUT"],
    ["멱등 키 재사용", new ServerWaasApiError(409, "IDEMPOTENCY_KEY_REUSED", "x"), "POUCHI_SUBMISSION_FAILED"],
    ["코드 없는 거절 (YF-03)", new ServerWaasApiError(400, "WAAS_REQUEST_FAILED", "x"), "POUCHI_SUBMISSION_FAILED"],
    ["네트워크", Object.assign(new TypeError("fetch failed"), { cause: new Error("ECONNRESET") }), "POUCHI_TIMEOUT"],
    ["SDK 값 검사 TypeError", new TypeError("createSignRequest requires a recipient address"), "VALIDATION"],
    ["알 수 없는 오류", new RangeError("boom"), "INTERNAL"],
  ];
  it.each(cases)("서명 요청 만들기: %s", async (_name, error, code) => {
    const r = rig();
    r.sdk.failWith = error;
    await expect(r.port.createSignRequest(REQ)).rejects.toMatchObject({ code });
    // 어댑터는 되풀이하지 않는다: SDK는 한 번만 불렸다
    expect(r.sdk.calls.create).toHaveLength(1);
  });

  it("요청 보기에서 404는 모르는 요청", async () => {
    const r = rig();
    const { requestId } = await r.port.createSignRequest(REQ);
    r.sdk.requests.clear();
    await expect(r.port.getSigningRequest(requestId)).rejects.toMatchObject({ code: "POUCHI_SUBMISSION_FAILED" });
    expect(r.sdk.calls.get).toHaveLength(1);
  });

  it("로그에는 앱 키, 요청 본문, 오류 메시지를 남기지 않는다", async () => {
    const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => undefined);
    const r = rig();
    r.sdk.failWith = new ServerWaasApiError(500, "SOME_CODE", "message with " + APP_KEY + " and errand-1");
    await expect(r.port.createSignRequest(REQ)).rejects.toBeDefined();
    const logged = warn.mock.calls.map((c) => String(c[0])).join("\n");
    expect(logged).toContain("SOME_CODE");
    expect(logged).not.toContain(APP_KEY);
    expect(logged).not.toContain("errand-1");
    warn.mockRestore();
  });
});

describe("SDK 불러오기", () => {
  it("SDK 파일이 없으면 받는 방법을 말하고 던진다 (목으로 바꾸지 않는다)", async () => {
    await expect(loadSdk(new URL("file:///nonexistent/pouchi/server.js"))).rejects.toMatchObject({ code: "INTERNAL", message: SDK_MISSING_MESSAGE });
    expect(SDK_MISSING_MESSAGE).toContain("pouchi:fetch-sdk");
  });
});

describe("브리지 결과 글자 모양", () => {
  afterEach(() => vi.restoreAllMocks());

  it("묶고 풀면 같고, 모양이 틀리면 null", () => {
    const h = { envelope: "a.b.c", codeVerifier: "v", requestId: "r" };
    expect(decodeBridgeHandle(encodeBridgeHandle(h))).toEqual(h);
    expect(decodeBridgeHandle(encodeBridgeHandle({ envelope: "a.b.c", codeVerifier: "v" }))).toEqual({ envelope: "a.b.c", codeVerifier: "v" });
    for (const bad of ["", "mock-login:x", BRIDGE_HANDLE_PREFIX + "!!", BRIDGE_HANDLE_PREFIX + Buffer.from("[]").toString("base64url"), BRIDGE_HANDLE_PREFIX + Buffer.from('{"envelope":1}').toString("base64url")]) {
      expect(decodeBridgeHandle(bad)).toBeNull();
    }
  });

  it("봉투에서 requestId와 flow만 읽고, 모양이 틀리면 null", () => {
    expect(peekEnvelope(envelopeOf({ requestId: "r1", flow: "sign" }))).toEqual({ requestId: "r1", flow: "sign", aud: APP_ID });
    for (const bad of ["a.b", "a.%%.c", envelopeOf({ flow: "sign" }), envelopeOf({ requestId: 1, flow: "sign" })]) expect(peekEnvelope(bad)).toBeNull();
  });

  it("앱의 네이티브 모듈이 같은 입력으로 만드는 글자와 같다 (packages/pouchi-native/src/real.test.ts가 같은 값을 쓴다)", () => {
    expect(BRIDGE_HANDLE_PREFIX).toBe("pouchi-bridge:v1:");
    const fromApp = "pouchi-bridge:v1:eyJlbnZlbG9wZSI6ImEuYi5jIiwiY29kZVZlcmlmaWVyIjoidnYt7ZWc6riAIiwicmVxdWVzdElkIjoicDEuZXlKMElqb2lkR2t0TVNKOS5tYWMifQ";
    const h = { envelope: "a.b.c", codeVerifier: "vv-한글", requestId: "p1.eyJ0IjoidGktMSJ9.mac" };
    expect(encodeBridgeHandle(h)).toBe(fromApp);
    expect(decodeBridgeHandle(fromApp)).toEqual(h);
  });
});
