import { Platform } from "react-native";
import { encodeBridgeHandle, transferIntentIdOf } from "./bridge-handle";
import { loadNativeModule } from "./native-module";
import type { NativeOpenConfig, NativeOpenResult, YongiPouchiNative } from "./native-module";
import { PouchiError } from "./types";
import type { PouchiConfig, PouchiLoginResult, PouchiNative, SignRequestInput, SignRequestResult } from "./types";

type VerificationKey = { kid: string; x: string; y: string };
type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export type RealPouchiDeps = {
  /** 네이티브 모듈 얻기. 없으면 null. 기본은 expo-modules-core로 찾는다. */
  load?: () => YongiPouchiNative | null;
  fetchImpl?: FetchLike;
  /** 개발 빌드면 http 복귀 주소와 사용자 지정 스킴도 받는다 (pouchi-native.md: 커스텀 스킴은 개발용 샌드박스에서만). */
  allowNonHttpsReturn?: boolean;
  keyTimeoutMs?: number;
  /** 시험용 시계 */
  now?: () => number;
  /** 창이 이 시간(밀리초) 넘게 끝나지 않으면 잠금을 푼다 (네이티브가 응답하지 않을 때 앱이 영영 막히지 않게). 자동으로 다시 열지는 않는다. */
  busyTimeoutMs?: number;
  /** 시험용 플랫폼 */
  platform?: { os: string; version: string | number };
};

/** 파우치 문서: https 복귀 주소(Universal Link)는 iOS 17.4 이상에서만 동작한다. 앱 배포 대상(16.4)보다 높다. */
const IOS_HTTPS_RETURN_MIN = [17, 4] as const;

/** "17.4.1" 같은 버전이 17.4 미만인가 (숫자 둘로 비교한다). */
function belowIosHttpsReturn(version: string | number): boolean {
  const [major = 0, minor = 0] = String(version).split(".").map((part) => Number.parseInt(part, 10) || 0);
  return major < IOS_HTTPS_RETURN_MIN[0] || (major === IOS_HTTPS_RETURN_MIN[0] && minor < IOS_HTTPS_RETURN_MIN[1]);
}
const DEFAULT_BUSY_TIMEOUT_MS = 10 * 60 * 1000;

/**
 * 파우치 네이티브 SDK를 감싼 실제 구현 (pouchi-native.md). 서명 요청은 길 NA: 서버가 만든 요청을 브리지 `sign`으로 연다.
 * 결과는 "창에서 무슨 일이 있었나"일 뿐이고 결제 성공은 서버가 체인으로 판정한다.
 * 규칙: 앱당 파우치 작업은 한 번에 하나(BUSY), 창을 닫으면 cancelled, 다시 열지 않는다 (사람이 다시 누를 때만).
 * 결과 읽기 실패나 시간 초과에도 자동으로 다시 열지 않는다.
 */
export function createNativePouchi(deps: RealPouchiDeps = {}): PouchiNative {
  const load = deps.load ?? loadNativeModule;
  const doFetch = deps.fetchImpl ?? ((url, init) => fetch(url, init));
  const allowNonHttps = deps.allowNonHttpsReturn ?? (typeof __DEV__ !== "undefined" && __DEV__);
  let config: PouchiConfig | undefined;
  let busySince: number | undefined;
  /** 이 작업이 창을 열기 전에 logout(취소)이 왔다: 키를 받아 오는 동안 취소해도 창이 뜨지 않게 native.open 직전에 본다 */
  let cancelRequested = false;
  const now = deps.now ?? (() => Date.now());
  const busyTimeout = deps.busyTimeoutMs ?? DEFAULT_BUSY_TIMEOUT_MS;
  const platform = deps.platform ?? { os: Platform.OS, version: Platform.Version };

  const ready = (): { native: YongiPouchiNative; config: PouchiConfig } => {
    if (config === undefined) throw new PouchiError("NOT_CONFIGURED", "configure를 먼저 부른다");
    const native = load();
    if (native === null) throw new PouchiError("NATIVE_MODULE_MISSING", "이 빌드에 파우치 네이티브 모듈이 없다 (개발 빌드를 다시 만든다)");
    if (!native.isSdkInstalled()) throw new PouchiError("SDK_NOT_INSTALLED", "파우치 SDK 파일이 이 빌드에 없다 (iOS: fetch:ios-sdk 뒤 prebuild)");
    return { native, config };
  };

  const exclusive = async <T>(work: () => Promise<T>): Promise<T> => {
    if (busySince !== undefined && now() - busySince < busyTimeout) throw new PouchiError("BUSY", "파우치 창이 이미 열려 있다");
    // 오래 끝나지 않은 창은 잠금만 푼다 (다시 열지는 않는다: 사람이 다시 누를 때만)
    const mine = now();
    busySince = mine;
    cancelRequested = false;
    try {
      return await work();
    } finally {
      if (busySince === mine) busySince = undefined;
    }
  };

  const open = async (flow: "login" | "sign", transferIntentId: string | null): Promise<NativeOpenResult> => {
    const { native, config: c } = ready();
    const origin = originOf(c.apiUrl);
    checkReturnUrl(c.returnUrl, allowNonHttps);
    if (/^https:/.test(c.returnUrl) && platform.os === "ios" && belowIosHttpsReturn(platform.version)) {
      throw new PouchiError("NATIVE_FAILED", "https 복귀 주소는 iOS 17.4 이상에서만 동작한다");
    }
    const key = await fetchKey(doFetch, origin, deps.keyTimeoutMs ?? 8000);
    const nativeConfig: NativeOpenConfig = {
      vaultUrl: origin + "/",
      callbackUrl: c.returnUrl,
      issuer: origin,
      tenantId: c.tenantId,
      keyKid: key.kid,
      keyX: key.x,
      keyY: key.y,
    };
    if (cancelRequested) throw Object.assign(new Error("창을 열기 전에 취소됐다"), { code: "SHEET_CANCELLED" });
    return native.open(flow, transferIntentId, nativeConfig);
  };

  return {
    configure(next) {
      config = next;
    },

    login(): Promise<PouchiLoginResult> {
      return exclusive(async () => {
        let result: NativeOpenResult;
        try {
          result = await open("login", null);
        } catch (e) {
          throw toLoginError(e);
        }
        if (result.outcome === "cancelled") throw new PouchiError("LOGIN_CANCELLED", "로그인 창을 닫았다");
        if (result.outcome !== "success") throw new PouchiError("NATIVE_FAILED", "로그인이 끝나지 않았다 " + result.error);
        return { kind: "session_handle", value: encodeBridgeHandle({ envelope: result.token, codeVerifier: result.codeVerifier }) };
      });
    },

    openSignRequest(input: SignRequestInput): Promise<SignRequestResult> {
      return exclusive(async () => {
        let result: NativeOpenResult;
        try {
          result = await open("sign", transferIntentIdOf(input.requestId));
        } catch (e) {
          const code = codeOf(e);
          if (code === "SHEET_CANCELLED") return { status: "cancelled" };
          // 요청이 만료됐다: 서버가 요청 상태로 판단한다
          if (code === "REQUEST_EXPIRED") return { status: "unknown" };
          throw toNativeFailed(e);
        }
        // 결과 핸들은 서버가 봉투를 확인할 수 있게 항상 같이 준다. 창의 결과 말은 힌트일 뿐이다.
        const resultHandle = encodeBridgeHandle({ envelope: result.token, codeVerifier: result.codeVerifier, requestId: input.requestId });
        if (result.outcome === "success") return { status: "approved", resultHandle };
        if (result.outcome === "cancelled") return { status: "cancelled", resultHandle };
        // 실패의 이유는 파우치 문서에 정해진 값이 없다 (미확인). 거절로 읽히는 글자만 rejected, 나머지는 서버가 판단한다.
        return { status: /reject|denied|decline/i.test(result.error) ? "rejected" : "unknown", resultHandle };
      });
    },

    async signSiweMessage(_message: string): Promise<string> {
      // 지금 iOS, Android 브리지에는 문장 서명이 없다 (pouchi.md 2b: 서명은 owner-call 요청뿐). 네이티브 코드를 지어내지 않는다.
      throw new PouchiError("UNSUPPORTED", "파우치 네이티브 브리지에 문장 서명이 아직 없다");
    },

    async logout(): Promise<void> {
      // 파우치 브리지에는 로그아웃 함수가 없다 (미확인: 금고 쪽 세션). 우리 세션 폐기는 서버가 하고, 여기서는 열린 창만 닫는다.
      if (busySince !== undefined) cancelRequested = true;
      const native = load();
      if (native !== null && native.isSdkInstalled()) native.cancel();
    },
  };
}

function originOf(apiUrl: string): string {
  const m = /^(https:\/\/[^/?#]+)\/?$/.exec(apiUrl);
  if (m?.[1] === undefined) throw new PouchiError("NOT_CONFIGURED", "apiUrl은 경로 없는 https 주소여야 한다");
  return m[1];
}

function checkReturnUrl(returnUrl: string, allowNonHttps: boolean): void {
  if (/^https:\/\/[^/?#]+\/[^?#]*$/.test(returnUrl)) return;
  if (allowNonHttps && /^[a-z][a-z0-9+.-]*:\/\//i.test(returnUrl)) return;
  throw new PouchiError("NOT_CONFIGURED", "복귀 주소는 경로가 있는 https 주소여야 한다 (개발 빌드만 사용자 지정 스킴 허용)");
}

async function fetchKey(doFetch: FetchLike, origin: string, timeoutMs: number): Promise<VerificationKey> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await doFetch(origin + "/v1/native-bridge/keys", { signal: controller.signal });
    if (!response.ok) throw new Error("status " + String(response.status));
    const body: unknown = await response.json();
    const keys = typeof body === "object" && body !== null ? (body as { keys?: unknown }).keys : undefined;
    // 결과 서명 키: ES256 서명용(use sig)만 본다. 값이 없으면 이 조건에 안 맞는 키로 보지 않는다.
    const found = Array.isArray(keys) ? keys.find(isSigningKey) : undefined;
    if (found === undefined) throw new Error("no key");
    return { kid: found.kid, x: found.x, y: found.y };
  } catch {
    throw new PouchiError("NATIVE_FAILED", "파우치 결과 확인 키를 받지 못했다");
  } finally {
    clearTimeout(timer);
  }
}

function isSigningKey(k: unknown): k is { kid: string; x: string; y: string } {
  if (typeof k !== "object" || k === null) return false;
  const r = k as Record<string, unknown>;
  return r.kty === "EC" && r.crv === "P-256" && r.use === "sig" && r.alg === "ES256" && typeof r.kid === "string" && typeof r.x === "string" && typeof r.y === "string";
}

function codeOf(e: unknown): string {
  const code = typeof e === "object" && e !== null ? (e as { code?: unknown }).code : undefined;
  return typeof code === "string" ? code : "";
}

function toLoginError(e: unknown): PouchiError {
  if (e instanceof PouchiError) return e;
  return codeOf(e) === "SHEET_CANCELLED" ? new PouchiError("LOGIN_CANCELLED", "로그인 창을 닫았다") : toNativeFailed(e);
}

function toNativeFailed(e: unknown): PouchiError {
  if (e instanceof PouchiError) return e;
  return new PouchiError("NATIVE_FAILED", "파우치 네이티브 오류 " + (codeOf(e) || "UNKNOWN"));
}
