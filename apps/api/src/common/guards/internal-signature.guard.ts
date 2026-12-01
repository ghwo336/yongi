import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { Inject, Injectable } from "@nestjs/common";
import { AppError, BRIDGE_SIGNATURE_HEADER, BRIDGE_SIGNATURE_PATTERN, BRIDGE_TIMESTAMP_HEADER, isBridgeTimestampFresh } from "@yongi/shared";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { CLOCK } from "../clock";
import type { Clock } from "../clock";
import { safeEqual, signInternal } from "../crypto";

// 서명 규칙(헤더 이름, 서명 대상 글, 시각 허용)은 @yongi/shared의 bridge-signature가 정한다. Node의 헤더 키는 소문자다.
const SIGNATURE_HEADER = BRIDGE_SIGNATURE_HEADER.toLowerCase();
const TIMESTAMP_HEADER = BRIDGE_TIMESTAMP_HEADER.toLowerCase();

type RawRequest = { method: string; originalUrl?: string; url: string; headers: Record<string, string | string[] | undefined>; rawBody?: Buffer };

/**
 * 서버와 브리지 사이 HMAC (api.md "내부 API"): `X-Signature` = hex(HMAC-SHA256(BRIDGE_SHARED_SECRET, `<X-Timestamp 초>.<메서드>.<경로>.<본문>`, 소문자 16진 64자만)),
 * 타임스탬프는 현재와 ±300초. BRIDGE_SHARED_SECRET이 비면 전부 거절한다.
 * (서명 문자열과 `X-Timestamp` 이름은 위키가 정하지 않아 고른 값이다. 브리지가 같은 규칙을 쓴다.)
 */
@Injectable()
export class InternalSignatureGuard implements CanActivate {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<RawRequest>();
    const secret = this.config.bridge.sharedSecret;
    const header = (name: string): string | undefined => {
      const v = req.headers[name];
      return Array.isArray(v) ? v[0] : v;
    };
    const signature = header(SIGNATURE_HEADER);
    const tsRaw = header(TIMESTAMP_HEADER);
    if (secret === undefined || signature === undefined || tsRaw === undefined || !/^[0-9]{1,12}$/.test(tsRaw) || !BRIDGE_SIGNATURE_PATTERN.test(signature)) {
      throw new AppError("FORBIDDEN", "내부 서명이 없다");
    }
    const tsSec = Number.parseInt(tsRaw, 10);
    if (!isBridgeTimestampFresh(tsSec, this.clock.nowMs())) {
      throw new AppError("FORBIDDEN", "내부 서명 시각이 어긋났다");
    }
    const body = req.rawBody === undefined ? "" : req.rawBody.toString("utf8");
    // 서명한 경로는 선에 실린 그대로 (접두사 /api 포함, 쿼리 제외)
    const path = (req.originalUrl ?? req.url).split("?")[0] ?? "";
    if (!safeEqual(signature, signInternal(secret, tsSec, req.method, path, body))) throw new AppError("FORBIDDEN", "내부 서명이 맞지 않는다");
    return true;
  }
}
