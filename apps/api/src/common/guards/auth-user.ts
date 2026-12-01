import type { ExecutionContext } from "@nestjs/common";
import { createParamDecorator } from "@nestjs/common";
import type { Address } from "@yongi/shared";

/** 세션 가드가 요청에 붙이는 사용자. walletAddress는 pouchi_accounts의 지갑 주소 (소문자 아님, 저장 그대로). */
export type AuthUser = { userId: string; sessionId: string; walletAddress: Address };

export type AuthedRequest = { user?: AuthUser; headers: Record<string, string | string[] | undefined> };

/** 컨트롤러 인자로 `req.user`를 받는다. SessionGuard 뒤에서만 쓴다. */
export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  const user = ctx.switchToHttp().getRequest<AuthedRequest>().user;
  if (user === undefined) throw new Error("CurrentUser는 SessionGuard 뒤에서만 쓴다");
  return user;
});
