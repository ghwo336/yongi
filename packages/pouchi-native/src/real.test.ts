import { BRIDGE_HANDLE_PREFIX, encodeBridgeHandle, transferIntentIdOf } from "./bridge-handle";
import { configure, login, logout, openSignRequest, setPouchiNative } from "./index";
import { createMockPouchi } from "./mock";
import type { NativeOpenConfig, NativeOpenResult, YongiPouchiNative } from "./native-module";
import type * as IndexModule from "./index";
import { createNativePouchi } from "./real";
import { PouchiError } from "./types";

const FAKE_CHAIN = 7;
// 시험 환경의 Platform 값에 기대지 않는다
const IOS17 = { os: "ios", version: "17.5" };
const CONFIG = { apiUrl: "https://vault.example.test", tenantId: "tenant", returnUrl: "https://app.example.test/pouchi/callback", chainId: FAKE_CHAIN };
const KEYS = { keys: [{ kty: "EC", crv: "P-256", kid: "k1", x: "xx", y: "yy", alg: "ES256", use: "sig" }] };

// 서버(apps/api bridge-handle.ts)가 같은 입력으로 만든 글자. 두 쪽 시험이 같은 값을 쓴다.
const SERVER_HANDLE = "pouchi-bridge:v1:eyJlbnZlbG9wZSI6ImEuYi5jIiwiY29kZVZlcmlmaWVyIjoidnYt7ZWc6riAIiwicmVxdWVzdElkIjoicDEuZXlKMElqb2lkR2t0TVNKOS5tYWMifQ";
const SERVER_REQUEST_ID = "p1.eyJzIjoic3ItMSIsInQiOiJ0aS0xIiwiayI6ImVycmFuZC0xIn0.mac";

type FakeNative = YongiPouchiNative & { opens: Array<{ flow: string; transferIntentId: string | null; config: NativeOpenConfig }>; cancels: number; next: Array<NativeOpenResult | Error> };

function fakeNative(installed = true): FakeNative {
  const f: FakeNative = {
    opens: [],
    cancels: 0,
    next: [],
    isSdkInstalled: () => installed,
    open(flow, transferIntentId, config) {
      f.opens.push({ flow, transferIntentId, config });
      const item = f.next.shift() ?? ok();
      return item instanceof Error ? Promise.reject(item) : Promise.resolve(item);
    },
    cancel() {
      f.cancels += 1;
    },
  };
  return f;
}

function ok(over: Partial<NativeOpenResult> = {}): NativeOpenResult {
  return { token: "h.p.s", codeVerifier: "v".repeat(43), requestId: "b1", flow: "login", outcome: "success", error: "", ...over };
}

function coded(code: string): Error {
  return Object.assign(new Error("native " + code), { code });
}

const tick = (): Promise<void> => new Promise<void>((resolve) => setTimeout(() => resolve(), 0));

const keysOk = (): Promise<{ ok: boolean; status: number; json(): Promise<unknown> }> => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(KEYS) });

function make(native: FakeNative | null, fetchImpl = jest.fn(keysOk)) {
  const pouchi = createNativePouchi({ load: () => native, fetchImpl, allowNonHttpsReturn: false, platform: IOS17 });
  pouchi.configure(CONFIG);
  return { pouchi, fetchImpl };
}

describe("실제 구현: 준비", () => {
  it("configure 전에는 NOT_CONFIGURED", async () => {
    const pouchi = createNativePouchi({ load: () => fakeNative(), fetchImpl: keysOk, platform: IOS17 });
    await expect(pouchi.login()).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
  });

  it("네이티브 모듈이 없으면 NATIVE_MODULE_MISSING, SDK 파일이 없으면 SDK_NOT_INSTALLED (목으로 바꾸지 않는다)", async () => {
    await expect(make(null).pouchi.login()).rejects.toMatchObject({ code: "NATIVE_MODULE_MISSING" });
    await expect(make(fakeNative(false)).pouchi.openSignRequest({ requestId: "r", title: "t" })).rejects.toMatchObject({ code: "SDK_NOT_INSTALLED" });
  });

  it("설정 값 검사: apiUrl은 경로 없는 https, 복귀 주소는 경로 있는 https (개발 빌드만 스킴 허용)", async () => {
    const native = fakeNative();
    const a = createNativePouchi({ load: () => native, fetchImpl: keysOk, allowNonHttpsReturn: false, platform: IOS17 });
    a.configure({ ...CONFIG, apiUrl: "http://vault.example.test" });
    await expect(a.login()).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
    a.configure({ ...CONFIG, returnUrl: "yongi://pouchi" });
    await expect(a.login()).rejects.toMatchObject({ code: "NOT_CONFIGURED" });
    const dev = createNativePouchi({ load: () => native, fetchImpl: keysOk, allowNonHttpsReturn: true, platform: IOS17 });
    dev.configure({ ...CONFIG, returnUrl: "yongi://pouchi" });
    await expect(dev.login()).resolves.toMatchObject({ kind: "session_handle" });
    expect(native.opens).toHaveLength(1);
  });
});

describe("실제 구현: 로그인", () => {
  it("공개 키를 받아 네이티브에 넘기고, 결과는 세션 핸들 한 글자로 묶는다", async () => {
    const native = fakeNative();
    const { pouchi, fetchImpl } = make(native);
    const out = await pouchi.login();
    expect(fetchImpl).toHaveBeenCalledWith("https://vault.example.test/v1/native-bridge/keys", expect.anything());
    expect(native.opens).toEqual([
      {
        flow: "login",
        transferIntentId: null,
        config: { vaultUrl: "https://vault.example.test/", callbackUrl: CONFIG.returnUrl, issuer: "https://vault.example.test", tenantId: "tenant", keyKid: "k1", keyX: "xx", keyY: "yy" },
      },
    ]);
    expect(out.kind).toBe("session_handle");
    expect(out.value.startsWith(BRIDGE_HANDLE_PREFIX)).toBe(true);
    expect(out.value).toBe(encodeBridgeHandle({ envelope: "h.p.s", codeVerifier: "v".repeat(43) }));
  });

  it("창을 닫으면 LOGIN_CANCELLED (오류든 결과의 cancelled든), 그 밖의 실패는 NATIVE_FAILED, 자동으로 다시 열지 않는다", async () => {
    const native = fakeNative();
    const { pouchi } = make(native);
    native.next.push(coded("SHEET_CANCELLED"), ok({ outcome: "cancelled" }), coded("PRESENTATION_FAILED"), ok({ outcome: "failed", error: "x" }));
    await expect(pouchi.login()).rejects.toMatchObject({ code: "LOGIN_CANCELLED" });
    await expect(pouchi.login()).rejects.toMatchObject({ code: "LOGIN_CANCELLED" });
    await expect(pouchi.login()).rejects.toMatchObject({ code: "NATIVE_FAILED" });
    await expect(pouchi.login()).rejects.toMatchObject({ code: "NATIVE_FAILED" });
    expect(native.opens).toHaveLength(4);
  });

  it("키를 못 받으면 창을 열지 않고 NATIVE_FAILED", async () => {
    const native = fakeNative();
    const { pouchi } = make(native, jest.fn(() => Promise.resolve({ ok: false, status: 503, json: () => Promise.resolve({}) })));
    await expect(pouchi.login()).rejects.toMatchObject({ code: "NATIVE_FAILED" });
    expect(native.opens).toHaveLength(0);
    const bad = make(native, jest.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ keys: [{ kty: "RSA", kid: "k" }] }) })));
    await expect(bad.pouchi.login()).rejects.toMatchObject({ code: "NATIVE_FAILED" });
    expect(native.opens).toHaveLength(0);
  });
});

describe("실제 구현: 키 고르기, 잠금 시간 초과, iOS 버전", () => {
  it("서명용 ES256 키만 쓴다 (use, alg가 맞지 않는 키는 건너뛴다)", async () => {
    const native = fakeNative();
    const keys = { keys: [{ kty: "EC", crv: "P-256", kid: "enc", x: "a", y: "b", alg: "ES256", use: "enc" }, { kty: "EC", crv: "P-256", kid: "rs", x: "a", y: "b", alg: "RS256", use: "sig" }, ...KEYS.keys] };
    const { pouchi } = make(native, jest.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(keys) })));
    await pouchi.login();
    expect(native.opens[0]?.config.keyKid).toBe("k1");
  });

  it("끝나지 않는 창은 시간이 지나면 잠금만 풀린다 (다시 열지는 않는다)", async () => {
    const native = fakeNative();
    native.open = (flow, transferIntentId, config) => {
      native.opens.push({ flow, transferIntentId, config });
      return new Promise<NativeOpenResult>(() => undefined);
    };
    let clock = 0;
    const pouchi = createNativePouchi({ load: () => native, fetchImpl: keysOk, allowNonHttpsReturn: false, platform: IOS17, now: () => clock, busyTimeoutMs: 1000 });
    pouchi.configure(CONFIG);
    void pouchi.login();
    await tick();
    await expect(pouchi.login()).rejects.toMatchObject({ code: "BUSY" });
    clock = 1001;
    void pouchi.login();
    await tick();
    expect(native.opens).toHaveLength(2);
  });

  it("https 복귀 주소는 iOS 17.4 미만이면 창을 열지 않고 이유를 말한다", async () => {
    const native = fakeNative();
    const old = createNativePouchi({ load: () => native, fetchImpl: keysOk, allowNonHttpsReturn: false, platform: { os: "ios", version: "16.7" } });
    old.configure(CONFIG);
    await expect(old.login()).rejects.toMatchObject({ code: "NATIVE_FAILED", message: expect.stringContaining("17.4") });
    expect(native.opens).toHaveLength(0);
    const ok17 = createNativePouchi({ load: () => native, fetchImpl: keysOk, allowNonHttpsReturn: false, platform: { os: "ios", version: "17.4" } });
    ok17.configure(CONFIG);
    await expect(ok17.login()).resolves.toBeDefined();
    const android = createNativePouchi({ load: () => native, fetchImpl: keysOk, allowNonHttpsReturn: false, platform: { os: "android", version: 34 } });
    android.configure(CONFIG);
    await expect(android.login()).resolves.toBeDefined();
  });
});

describe("실제 구현: 서명 요청 열기", () => {
  const requestId = SERVER_REQUEST_ID;

  it("서버의 요청 id에서 의도 id를 꺼내 sign으로 연다. 승인 결과는 요청 id를 묶은 핸들과 함께", async () => {
    const native = fakeNative();
    const { pouchi } = make(native);
    const out = await pouchi.openSignRequest({ requestId, title: "결제" });
    expect(native.opens[0]).toMatchObject({ flow: "sign", transferIntentId: "ti-1" });
    expect(out).toEqual({ status: "approved", resultHandle: encodeBridgeHandle({ envelope: "h.p.s", codeVerifier: "v".repeat(43), requestId }) });
  });

  it("닫음은 cancelled, 만료는 unknown, 거절로 읽히는 실패는 rejected, 이유 모를 실패는 unknown (서버가 판단한다)", async () => {
    const native = fakeNative();
    const { pouchi } = make(native);
    native.next.push(coded("SHEET_CANCELLED"), coded("REQUEST_EXPIRED"), ok({ outcome: "failed", error: "user_rejected" }), ok({ outcome: "failed", error: "boom" }), ok({ outcome: "cancelled" }));
    const input = { requestId, title: "t" };
    await expect(pouchi.openSignRequest(input)).resolves.toEqual({ status: "cancelled" });
    await expect(pouchi.openSignRequest(input)).resolves.toEqual({ status: "unknown" });
    expect(await pouchi.openSignRequest(input)).toMatchObject({ status: "rejected" });
    expect(await pouchi.openSignRequest(input)).toMatchObject({ status: "unknown" });
    expect(await pouchi.openSignRequest(input)).toMatchObject({ status: "cancelled" });
  });

  it("다른 네이티브 오류는 던진다 (자동으로 다시 열지 않는다)", async () => {
    const native = fakeNative();
    const { pouchi } = make(native);
    native.next.push(coded("CALLBACK_NOT_ALLOWED"));
    await expect(pouchi.openSignRequest({ requestId, title: "t" })).rejects.toMatchObject({ code: "NATIVE_FAILED", message: expect.stringContaining("CALLBACK_NOT_ALLOWED") });
    expect(native.opens).toHaveLength(1);
  });

  it("창이 열려 있는 동안 두 번째 작업은 BUSY, 끝나면 다시 열 수 있다", async () => {
    const native = fakeNative();
    let release: (() => void) | undefined;
    native.open = (flow, transferIntentId, config) => {
      native.opens.push({ flow, transferIntentId, config });
      return new Promise<NativeOpenResult>((resolve) => {
        release = () => resolve(ok());
      });
    };
    const { pouchi } = make(native);
    const first = pouchi.login();
    await expect(pouchi.openSignRequest({ requestId, title: "t" })).rejects.toBeInstanceOf(PouchiError);
    await expect(pouchi.login()).rejects.toMatchObject({ code: "BUSY" });
    await tick();
    release?.();
    await expect(first).resolves.toMatchObject({ kind: "session_handle" });
    const second = pouchi.login();
    await tick();
    release?.();
    await expect(second).resolves.toBeDefined();
  });
});

describe("실제 구현: 로그아웃", () => {
  it("열린 창을 닫는다. 네이티브가 없어도 던지지 않는다", async () => {
    const native = fakeNative();
    await make(native).pouchi.logout();
    expect(native.cancels).toBe(1);
    await expect(make(null).pouchi.logout()).resolves.toBeUndefined();
  });
});

describe("실제 구현: 키를 받아 오는 동안 취소", () => {
  it("창을 열기 전에 logout이 오면 창을 열지 않고 로그인은 LOGIN_CANCELLED", async () => {
    const native = fakeNative();
    let releaseKeys: () => void = () => undefined;
    const slowKeys = jest.fn(() => new Promise<Awaited<ReturnType<typeof keysOk>>>((resolve) => (releaseKeys = () => void keysOk().then(resolve))));
    const { pouchi } = make(native, slowKeys as never);
    const pending = pouchi.login();
    await tick();
    await pouchi.logout();
    releaseKeys();
    await expect(pending).rejects.toMatchObject({ code: "LOGIN_CANCELLED" });
    expect(native.opens).toHaveLength(0);
    // 다음 로그인은 영향받지 않는다
    const again = pouchi.login();
    await tick();
    releaseKeys();
    await expect(again).resolves.toMatchObject({ kind: "session_handle" });
    expect(native.opens).toHaveLength(1);
  });

  it("서명 창도 같다: 열기 전에 취소되면 cancelled", async () => {
    const native = fakeNative();
    let releaseKeys: () => void = () => undefined;
    const slowKeys = jest.fn(() => new Promise<Awaited<ReturnType<typeof keysOk>>>((resolve) => (releaseKeys = () => void keysOk().then(resolve))));
    const { pouchi } = make(native, slowKeys as never);
    const pending = pouchi.openSignRequest({ requestId: SERVER_REQUEST_ID, title: "t" });
    await tick();
    await pouchi.logout();
    releaseKeys();
    await expect(pending).resolves.toEqual({ status: "cancelled" });
    expect(native.opens).toHaveLength(0);
  });
});

describe("서버와 같은 글자 모양", () => {
  it("서버가 만든 글자와 같게 묶는다 (한글 포함)", () => {
    expect(encodeBridgeHandle({ envelope: "a.b.c", codeVerifier: "vv-한글", requestId: "p1.eyJ0IjoidGktMSJ9.mac" })).toBe(SERVER_HANDLE);
  });

  it("요청 id에서 의도 id를 꺼낸다. 모르는 모양이면 요청 id 그대로", () => {
    expect(transferIntentIdOf(SERVER_REQUEST_ID)).toBe("ti-1");
    expect(transferIntentIdOf("plain-intent")).toBe("plain-intent");
    expect(transferIntentIdOf("p1.!!!.mac")).toBe("p1.!!!.mac");
  });
});

describe("기본 구현 선택", () => {
  it("기본은 실제 구현이다: 이 시험 환경에는 네이티브 모듈이 없어 NATIVE_MODULE_MISSING (목으로 승인되지 않는다)", async () => {
    // 모듈 상태를 처음으로: 목을 끼웠다 빼는 대신 새 모듈 사본으로 본다
    let fresh: typeof IndexModule | undefined;
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      fresh = require("./index") as typeof IndexModule;
    });
    fresh?.configure(CONFIG);
    await expect(fresh?.login()).rejects.toMatchObject({ code: "NATIVE_MODULE_MISSING" });
  });

  it("실제 구현은 문장 서명을 지원하지 않는다 (UNSUPPORTED, 창을 열지 않는다)", async () => {
    const native = fakeNative();
    const pouchi = createNativePouchi({ load: () => native, fetchImpl: keysOk, platform: IOS17 });
    pouchi.configure(CONFIG);
    await expect(pouchi.signSiweMessage("m")).rejects.toMatchObject({ code: "UNSUPPORTED" });
  });

  it("목은 setPouchiNative로만 들어온다", async () => {
    const mock = createMockPouchi({ sign: ["rejected"] });
    setPouchiNative(mock);
    configure(CONFIG);
    await login();
    await expect(openSignRequest({ requestId: "x", title: "t" })).resolves.toEqual({ status: "rejected" });
    await logout();
    expect(mock.calls).toMatchObject({ login: 1, logout: 1 });
  });
});
