import type { CanActivate, ExecutionContext } from "@nestjs/common";
import { Inject, Injectable } from "@nestjs/common";
import { AppError } from "@yongi/shared";
import type { AuthedRequest, AuthUser } from "./auth-user";

/** 세션 토큰을 사용자로 바꾸는 쪽. auth 모듈이 구현해 이 토큰으로 내보낸다 (common이 modules를 import하지 않는다). */
export const SESSION_VERIFIER = "SESSION_VERIFIER";
export interface SessionVerifier {
  /** 없음, 만료, 폐기면 null. */
  verify(token: string): Promise<AuthUser | null>;
}

export function bearerToken(header: string | string[] | undefined): string | undefined {
  const value = Array.isArray(header) ? header[0] : header;
  const match = value === undefined ? null : /^Bearer\s+(\S+)$/i.exec(value);
  return match?.[1];
}

/** `Authorization: Bearer` 세션 토큰 → `req.user`. 없거나 틀리면 AUTH_REQUIRED (401). */
@Injectable()
export class SessionGuard implements CanActivate {
  constructor(@Inject(SESSION_VERIFIER) private readonly verifier: SessionVerifier) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const token = bearerToken(req.headers["authorization"]);
    if (token === undefined) throw new AppError("AUTH_REQUIRED", "로그인이 필요하다");
    const user = await this.verifier.verify(token);
    if (user === null) throw new AppError("AUTH_REQUIRED", "세션이 없거나 끝났다");
    req.user = user;
    return true;
  }
}
