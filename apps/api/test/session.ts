import { Global, Module } from "@nestjs/common";
import type { Type } from "@nestjs/common";
import type { AuthUser } from "../src/common/guards/auth-user";
import { SESSION_VERIFIER } from "../src/common/guards/session.guard";
import type { SessionVerifier } from "../src/common/guards/session.guard";

/** 시험용 세션: 토큰 문자열 → 사용자. 실제 auth 모듈 없이 컨트롤러 시험을 돌린다. */
export function fakeSessionModule(sessions: Record<string, AuthUser>): Type<unknown> {
  const verifier: SessionVerifier = { verify: async (token) => sessions[token] ?? null };
  @Global()
  @Module({ providers: [{ provide: SESSION_VERIFIER, useValue: verifier }], exports: [SESSION_VERIFIER] })
  class FakeSessionModule {}
  return FakeSessionModule;
}

/** 지갑 주소가 필요한 시험용 사용자. 주소는 가짜다 (체인 값 아님). */
export function authUser(userId: string, walletAddress: `0x${string}`): AuthUser {
  return { userId, sessionId: "s-" + userId, walletAddress };
}
