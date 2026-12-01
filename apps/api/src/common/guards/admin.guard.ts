import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { Inject, Injectable } from "@nestjs/common";
import { AppError } from "@yongi/shared";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { safeEqual } from "../crypto";
import type { AuthedRequest } from "./auth-user";
import { bearerToken } from "./session.guard";

/**
 * 운영자 가드: `Authorization: Bearer <ADMIN_API_KEY>` (사용자 세션과 다른 키, 체인 운영자 키와도 다르다).
 * ADMIN_API_KEY가 비어 있으면 admin 경로는 전부 거절한다. 사용자 세션으로 부르면 FORBIDDEN (403).
 */
@Injectable()
export class AdminGuard implements CanActivate {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const token = bearerToken(req.headers["authorization"]);
    if (token === undefined) throw new AppError("AUTH_REQUIRED", "운영자 키가 필요하다");
    const key = this.config.adminApiKey;
    if (key === undefined || !safeEqual(token, key)) throw new AppError("FORBIDDEN", "운영자 경로다");
    return true;
  }
}
