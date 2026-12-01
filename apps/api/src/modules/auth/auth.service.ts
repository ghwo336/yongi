import { Inject, Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import type { MeUser } from "@yongi/shared";
import { AppError } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { keyedHash, randomToken } from "../../common/crypto";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent } from "../../common/events";
import type { AuthUser } from "../../common/guards/auth-user";
import type { SessionVerifier } from "../../common/guards/session.guard";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { AgentsService } from "../agents/agents.service";
import { POUCHI_PORT } from "../pouchi/pouchi.port";
import type { PouchiPort } from "../pouchi/pouchi.port";
import { shortHex } from "../../common/short-hex";
import { UsersService } from "../users/users.service";
import { AuthRepository } from "./auth.repository";

/** 세션 만료 30일 (auth.md). 로그아웃은 즉시 폐기. */
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * 파우치 로그인 결과 검증, 우리 세션 발급과 폐기 (auth.md). 세션 토큰은 32바이트 무작위, DB에는 서버 키로 묶은 해시만.
 * 파우치 SDK는 pouchi 모듈 밖에서 import하지 않는다 (PouchiPort만 쓴다).
 */
@Injectable()
export class AuthService implements SessionVerifier {
  constructor(
    @Inject(AuthRepository) private readonly repo: AuthRepository,
    @Inject(POUCHI_PORT) private readonly pouchi: PouchiPort,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(AgentsService) private readonly agents: AgentsService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** 로그인 결과(session handle 또는 access token)를 검증하고 세션을 낸다. 처음이면 사용자와 용이 행을 만든다. */
  async login(input: { kind: "session_handle" | "access_token"; value: string }): Promise<{ sessionToken: string; user: MeUser }> {
    const account = await this.pouchi.verifyLogin(input);
    const { userId, walletAddress } = await this.users.create({
      displayName: shortHex(account.walletAddress),
      walletId: account.walletId,
      walletAddress: account.walletAddress,
      tenantId: account.tenantId,
      ...(account.appId === undefined ? {} : { appId: account.appId }),
    });
    await this.agents.init(userId, walletAddress);
    const token = randomToken(32);
    const now = this.clock.nowMs();
    await this.repo.insert({ id: this.hash(token), userId, expiresAt: new Date(now + SESSION_TTL_MS) });
    const { user } = await this.users.getMe(userId);
    return { sessionToken: token, user };
  }

  /** 세션 가드가 부른다. 없음, 만료, 폐기면 null. */
  async verify(token: string): Promise<AuthUser | null> {
    const id = this.hash(token);
    const row = await this.repo.find(id);
    if (row === undefined || row.revokedAt !== null || row.expiresAt.getTime() <= this.clock.nowMs()) return null;
    return { userId: row.userId, sessionId: row.id, walletAddress: await this.users.walletOf(row.userId) };
  }

  async logout(sessionId: string): Promise<void> {
    await this.repo.revoke(sessionId, new Date(this.clock.nowMs()));
  }

  /** 그 사용자의 모든 세션을 끝낸다 (계정 지우기). */
  async revokeAll(userId: string): Promise<void> {
    await this.repo.revokeAllOf(userId, new Date(this.clock.nowMs()));
  }

  @OnEvent(EVENTS.accountDeleted)
  async onAccountDeleted(event: AccountDeletedEvent): Promise<void> {
    await this.repo.removeAllOf(event.userId);
  }

  private hash(token: string): string {
    if (token.length === 0) throw new AppError("AUTH_REQUIRED", "세션 토큰이 없다");
    return keyedHash(this.config.sessionSecret, "session", token);
  }
}
