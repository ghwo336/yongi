import { Hex32Schema } from "@yongi/shared";

/**
 * 마루 KYC 서버를 앱이 직접 부른다 (Y-29). 이름, 전화번호, 생년월일과 KYC 세션 쿠키는 우리 서버를 지나지 않는다.
 * KYC 서버는 공식 문서가 없다: 공개 웹 번들에서 읽은 경로와 모양이다 (docs/wiki/maroo/facts.md "마루 KYC 서버 흐름", 추론).
 * 쿠키 세션은 앱의 fetch(credentials: include)가 맡는다. 입력값은 오류, 로그에 넣지 않는다 (이 파일은 로그를 쓰지 않는다).
 */
export type KycPayload = { name: string; phone: string; birthdate: string };

export type KycRequestOutcome = { kind: "sent"; resendCooldownSec?: number } | { kind: "taken"; address: string };

/**
 * `pending`: 아직 확인된 양성 신호가 없다 (모르는 응답은 모두 여기). `verified`는 응답에서 attestation id(Hex32)를 꺼냈을 때만이고,
 * 그 id로 우리 서버가 체인에서 판정한다. 그 전에는 인증됨이 아니다.
 */
export type KycVerifyOutcome =
  | { kind: "verified"; attestationUid: string }
  | { kind: "taken"; address: string }
  | { kind: "expired" }
  | { kind: "pending" };

export type MarooKycClient = {
  /** 문장 받기, 서명, 로그인. `sign`은 파우치 서명 (지원 안 하면 던진다). */
  login(address: string, sign: (message: string) => Promise<string>): Promise<void>;
  request(payload: KycPayload): Promise<KycRequestOutcome>;
  verify(): Promise<KycVerifyOutcome>;
  /** KYC 로그인(쿠키) 정리. best effort: 실패해도 던지지 않는다. 로그아웃, 계정 삭제, 인증 완료 때 부른다. */
  clear(): Promise<void>;
};

/** unconfigured: 주소가 없다 (닫힌 쪽). unauthorized: KYC 로그인이 없거나 지났다. rejected: KYC가 받아 주지 않았다. unavailable: 닿지 않음, 5xx. */
export class MarooKycError extends Error {
  constructor(readonly kind: "unconfigured" | "unauthorized" | "rejected" | "unavailable", message: string) {
    super(message);
    this.name = "MarooKycError";
  }
}

const TIMEOUT_MS = 10_000;

/**
 * KYC 완료 응답에서 attestation id를 꺼내는 곳 (이 한 곳만). 어떤 키에 있는지는 미확인, Q-11 (확인 필요: 마루 팀).
 * 지금은 본문 또는 data, result 안의 `attestationUid`, `attestationId`, `uid` 중 Hex32 모양인 것만 받는다. 못 꺼내면 null (인증됨이 아니다).
 */
export function attestationUidOf(body: unknown): string | null {
  const layers = [body, ...(isRecord(body) ? [body["data"], body["result"]] : [])];
  for (const layer of layers) {
    if (!isRecord(layer)) continue;
    for (const key of ["attestationUid", "attestationId", "uid"]) {
      const parsed = Hex32Schema.safeParse(layer[key]);
      if (parsed.success) return parsed.data;
    }
  }
  return null;
}

type FetchLike = typeof fetch;

/** 실제 KYC 호출. 주소가 없으면 닫힌 클라이언트(모든 호출이 unconfigured). 자동으로 다시 부르지 않는다. */
export function createMarooKyc(baseUrl: string | undefined, doFetch: FetchLike = (input, init) => fetch(input, init)): MarooKycClient {
  const base = baseUrl?.trim().replace(/\/+$/, "") ?? "";
  const call = async (path: string, body: unknown): Promise<Response> => {
    if (base === "") throw new MarooKycError("unconfigured", "마루 KYC 주소가 없다");
    try {
      return await doFetch(base + "/api/v1" + path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        credentials: "include",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new MarooKycError("unavailable", "KYC 서버에 닿지 않았다");
    }
  };
  return {
    async login(address, sign) {
      const first = await call("/auth/message", { address });
      if (!first.ok) throw failure(first.status);
      const message = (await readJson(first))?.["message"];
      if (typeof message !== "string" || message === "") throw new MarooKycError("unavailable", "KYC 응답 모양이 다르다");
      const signature = await sign(message);
      const second = await call("/auth/signin", { message, signature });
      if (!second.ok) throw failure(second.status);
    },

    async request(payload) {
      const res = await call("/kyc/request", payload);
      if (res.ok) return { kind: "sent" };
      const taken = takenOf(await readJson(res));
      if (taken !== null) return { kind: "taken", address: taken };
      throw failure(res.status);
    },

    async verify() {
      const res = await call("/kyc/verify", {});
      const body = await readJson(res);
      if (res.ok) {
        // 확인된 양성 신호(attestation id)가 있을 때만 verified. 모르는 2xx는 pending
        const uid = attestationUidOf(body);
        return uid === null ? { kind: "pending" } : { kind: "verified", attestationUid: uid };
      }
      const taken = takenOf(body);
      if (taken !== null) return { kind: "taken", address: taken };
      if (codeOf(body) === "KYC_NOT_IN_PROGRESS") return { kind: "expired" };
      if (res.status === 401) throw new MarooKycError("unauthorized", "KYC 로그인이 없다");
      if (res.status >= 500 || res.status === 429) throw new MarooKycError("unavailable", "KYC 서버가 지금 답하지 못한다");
      return { kind: "pending" };
    },

    async clear() {
      if (base === "") return;
      try {
        await call("/auth/logout", {});
      } catch {
        // 못 지워도 흐름은 계속
      }
    },
  };
}

function failure(status: number): MarooKycError {
  if (status === 401) return new MarooKycError("unauthorized", "KYC 로그인이 없다");
  if (status >= 500 || status === 429) return new MarooKycError("unavailable", "KYC 서버가 지금 답하지 못한다");
  return new MarooKycError("rejected", "KYC 서버가 받아 주지 않았다");
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

async function readJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await res.json();
    return isRecord(body) ? body : null;
  } catch {
    return null;
  }
}

function codeOf(body: Record<string, unknown> | null): string {
  const e = body?.["error"];
  const c = body?.["code"] ?? (isRecord(e) ? e["code"] : undefined);
  return typeof c === "string" ? c : "";
}

function takenOf(body: Record<string, unknown> | null): string | null {
  if (codeOf(body) !== "KYC_ALREADY_COMPLETED") return null;
  const e = body?.["error"];
  const a = body?.["existingAddress"] ?? (isRecord(e) ? e["existingAddress"] : undefined);
  return typeof a === "string" && a !== "" ? a : null;
}
