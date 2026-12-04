import { MarooKycError } from "./kyc-client";
import type { KycCookie, KycPayload, KycRequestResult, KycVerifyResult, MarooKycPort } from "./kyc-client";

const TIMEOUT_MS = 10_000;

type FetchLike = typeof fetch;

/**
 * 실제 마루 KYC 서버 호출 (공식 문서 없음, 공개 웹 번들에서 읽음). 자동으로 다시 부르지 않는다.
 * 본문, 쿠키, 서명, 입력값은 오류 글에 넣지 않는다.
 *
 * 가정 (미확인, 확인 필요: 마루 팀):
 * - 성공은 2xx. 아직 승인 전일 때 verify가 무엇을 주는지 모른다: 2xx가 아니고 아는 오류 코드도 아니면 "아직"(pending)으로 본다.
 *   2xx여도 본문이 아직 승인 전을 뜻하면(success false, verified false, status에 pending 계열 글) pending이다.
 * - 오류 코드는 본문 `code` 또는 `error.code`, 이미 인증한 지갑은 `existingAddress`(본문 또는 error 안).
 * - 다시 보내기 대기 시간은 알려 주는지 모른다: 비워 두면 서비스가 기본값을 쓴다.
 */
export class FetchMarooKyc implements MarooKycPort {
  private readonly base: string;

  constructor(baseUrl: string, private readonly doFetch: FetchLike = (input, init) => fetch(input, init)) {
    this.base = baseUrl.replace(/\/+$/, "");
  }

  async message(address: string): Promise<string> {
    const res = await this.call("/api/v1/auth/message", { address });
    if (!res.ok) throw failure(res.status);
    const message = (await readJson(res))?.["message"];
    if (typeof message !== "string" || message === "") throw new MarooKycError("unavailable", "KYC 응답 모양이 다르다");
    return message;
  }

  async signin(args: { message: string; signature: string }): Promise<KycCookie> {
    const res = await this.call("/api/v1/auth/signin", args);
    if (!res.ok) throw failure(res.status);
    const cookie = cookieOf(res);
    if (cookie === "") throw new MarooKycError("unavailable", "KYC 로그인 쿠키가 없다");
    return cookie;
  }

  async request(cookie: KycCookie, payload: KycPayload): Promise<KycRequestResult> {
    const res = await this.call("/api/v1/kyc/request", payload, cookie);
    if (res.ok) return { kind: "sent" };
    const body = await readJson(res);
    const taken = takenOf(body);
    if (taken !== null) return { kind: "taken", address: taken };
    throw failure(res.status);
  }

  async verify(cookie: KycCookie): Promise<KycVerifyResult> {
    const res = await this.call("/api/v1/kyc/verify", {}, cookie);
    const body = await readJson(res);
    if (res.ok) return stillPending(body) ? { kind: "pending" } : { kind: "verified" };
    const taken = takenOf(body);
    if (taken !== null) return { kind: "taken", address: taken };
    const code = codeOf(body);
    if (code === "KYC_NOT_IN_PROGRESS") return { kind: "expired" };
    if (res.status === 401) throw new MarooKycError("unauthorized", "KYC 로그인이 없다");
    if (res.status >= 500 || res.status === 429) throw new MarooKycError("unavailable", "KYC 서버가 지금 답하지 못한다");
    return { kind: "pending" };
  }

  private async call(path: string, body: unknown, cookie?: KycCookie): Promise<Response> {
    try {
      return await this.doFetch(this.base + path, {
        method: "POST",
        headers: { "content-type": "application/json", ...(cookie === undefined ? {} : { cookie }) },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      // 원인(주소, 본문)을 글에 넣지 않는다
      throw new MarooKycError("unavailable", "KYC 서버에 닿지 않았다");
    }
  }
}

function failure(status: number): MarooKycError {
  if (status === 401) return new MarooKycError("unauthorized", "KYC 로그인이 없다");
  if (status >= 500 || status === 429) return new MarooKycError("unavailable", "KYC 서버가 지금 답하지 못한다");
  return new MarooKycError("rejected", "KYC 서버가 받아 주지 않았다");
}

async function readJson(res: Response): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await res.json();
    return typeof body === "object" && body !== null && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Set-Cookie의 이름=값만 이어 붙인다 (속성은 뺀다). */
function cookieOf(res: Response): string {
  const lines = typeof res.headers.getSetCookie === "function" ? res.headers.getSetCookie() : [];
  return lines
    .map((line) => line.split(";")[0]?.trim() ?? "")
    .filter((pair) => pair.includes("="))
    .join("; ");
}

function inner(body: Record<string, unknown> | null): Record<string, unknown> | null {
  const e = body?.["error"];
  return typeof e === "object" && e !== null ? (e as Record<string, unknown>) : null;
}

function codeOf(body: Record<string, unknown> | null): string {
  const c = body?.["code"] ?? inner(body)?.["code"];
  return typeof c === "string" ? c : "";
}

function takenOf(body: Record<string, unknown> | null): string | null {
  if (codeOf(body) !== "KYC_ALREADY_COMPLETED") return null;
  const a = body?.["existingAddress"] ?? inner(body)?.["existingAddress"];
  return typeof a === "string" && a !== "" ? a : null;
}

function stillPending(body: Record<string, unknown> | null): boolean {
  if (body === null) return false;
  if (body["success"] === false || body["verified"] === false) return true;
  const status = body["status"] ?? body["state"];
  return typeof status === "string" && /pending|progress|wait/i.test(status);
}
