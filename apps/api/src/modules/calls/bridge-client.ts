import { Inject, Injectable } from "@nestjs/common";
import { AppError, BRIDGE_SIGNATURE_HEADER, BRIDGE_TIMESTAMP_HEADER } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { signInternal } from "../../common/crypto";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";

export const BRIDGE_FETCH = "CALL_BRIDGE_FETCH";
export const BRIDGE_TIMEOUT_MS = 8000;
/** 상태 점검 핑의 시간 제한 (`/health/deep`이 느려지지 않게 짧게). */
export const BRIDGE_PING_TIMEOUT_MS = 2000;

/**
 * 브리지가 받았는지 모르는 실패 (연결 실패, 시간 초과). 거절 응답과 다르다: 전화가 이미 걸렸을 수 있다.
 * 호출한 쪽이 통화를 "끝남"으로 닫지 않고 열어 둔다 (끊기가 브리지에 닿게). 같은 키로 한 번 다시 묻는 것만 허용한다 (CLAUDE.md 9, 브리지는 같은 callRef를 한 번만 건다).
 */
export class BridgeIndeterminateError extends AppError {
  constructor(why: string) {
    super("SERVICE_UNAVAILABLE", "전화 브리지가 받았는지 모른다 (" + why + ")");
    this.name = "BridgeIndeterminateError";
  }
}

/** 브리지가 거절한 이유 (본문 `code`). 번호 목록 밖은 서버 쪽 코드로 바꾼다. */
const REJECT_CODES: Record<string, "CALL_NUMBER_NOT_ALLOWED"> = { number_not_allowed: "CALL_NUMBER_NOT_ALLOWED" };

/**
 * 서버 -> 브리지 호출 (api.md "내부 API"): HMAC 서명(`X-Timestamp`, `X-Signature`, 메서드와 경로까지 묶음), 시간 제한 8초.
 * 자동으로 다시 부르지 않는다 (CLAUDE.md 9): 실패는 그대로 위로 올라가고 사람이 다시 누를 때만 다시 건다.
 * 본문과 오류 글에 번호를 싣지 않는다 (번호는 본문 안에만 있고 로그에 남기지 않는다).
 */
@Injectable()
export class BridgeClient {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(BRIDGE_FETCH) private readonly doFetch: typeof fetch,
  ) {}

  /**
   * 브리지가 살아 있나 (`GET /health`, 서명 없음, 비밀도 안 싣는다). 주소가 없거나 시간 안에 못 닿거나 200이 아니면 false.
   * 던지지 않고 다시 부르지도 않는다 (상태 점검은 한 번만 묻는다). 전화를 걸지도 않는다.
   */
  async ping(): Promise<boolean> {
    const { url } = this.config.bridge;
    if (url === undefined) return false;
    try {
      const res = await this.doFetch(new URL(url.replace(/\/+$/, "") + "/health"), { method: "GET", signal: AbortSignal.timeout(BRIDGE_PING_TIMEOUT_MS) });
      return res.status === 200;
    } catch {
      return false;
    }
  }

  async post(path: string, body?: unknown): Promise<void> {
    const { url, sharedSecret } = this.config.bridge;
    if (url === undefined || sharedSecret === undefined) throw new AppError("SERVICE_UNAVAILABLE", "설정 없음: CALL_BRIDGE_URL, BRIDGE_SHARED_SECRET (전화 브리지)");
    const raw = body === undefined ? "" : JSON.stringify(body);
    const target = new URL(url.replace(/\/+$/, "") + path);
    // 서명하는 경로는 선에 실리는 그대로 (브리지가 받는 경로)
    const ts = Math.floor(this.clock.nowMs() / 1000);
    let res: Response;
    try {
      res = await this.doFetch(target, {
        method: "POST",
        headers: {
          ...(body === undefined ? {} : { "content-type": "application/json" }),
          [BRIDGE_TIMESTAMP_HEADER]: String(ts),
          [BRIDGE_SIGNATURE_HEADER]: signInternal(sharedSecret, ts, "POST", target.pathname, raw),
        },
        ...(body === undefined ? {} : { body: raw }),
        signal: AbortSignal.timeout(BRIDGE_TIMEOUT_MS),
      });
    } catch (error) {
      throw new BridgeIndeterminateError(error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError") ? "시간 초과" : "연결 실패");
    }
    if (res.status === 204 || res.ok) return;
    let code: string | undefined;
    try {
      code = ((await res.json()) as { code?: unknown }).code as string | undefined;
    } catch {
      code = undefined;
    }
    const mapped = code === undefined ? undefined : REJECT_CODES[code];
    if (mapped !== undefined) throw new AppError(mapped, "브리지가 번호 목록 밖이라 거절했다");
    if (res.status === 404) throw new AppError("NOT_FOUND", "그 통화는 이미 끝났다");
    if (res.status === 409) throw new AppError("VALIDATION", "지금은 할 수 없다 (" + (code ?? "conflict") + ")");
    throw new AppError("SERVICE_UNAVAILABLE", "전화 브리지가 거절했다 (HTTP " + res.status + (code === undefined ? "" : " " + code) + ")");
  }
}
