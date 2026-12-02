import type { OnModuleInit } from "@nestjs/common";
import { Inject, Injectable } from "@nestjs/common";
import { AppError } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { keyedHash, randomToken } from "../../common/crypto";
import { uuidv7 } from "../../common/ids";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { JobsService } from "../jobs/jobs.service";
import { ConsentRepository } from "./consent.repository";

export type ConsentAction = "pay" | "call" | "cancel" | "limit" | "peer";

/** 만료: 결제, 전화, 취소 5분, 한도 10분 (safety/consent.md, 설정값). */
export const CONSENT_TTL_MS: Readonly<Record<ConsentAction, number>> = {
  pay: 5 * 60_000,
  call: 5 * 60_000,
  cancel: 5 * 60_000,
  limit: 10 * 60_000,
  /** 돈 없는 용이끼리 확인 (매물 올리기, 구하기 걸기, 성사 확인). 판매자 확인 기한이 2시간이다 (market.md). */
  peer: 2 * 60 * 60_000,
};

/** 만료된 토큰 행을 지우기 전 남겨 두는 시간. 그 안에는 "만료"와 "이미 씀"을 구별해 답할 수 있다. */
export const CONSENT_RETENTION_MS = 60 * 60_000;

export type ConsumeInput = { userId: string; errandId: string; payloadHash: string; action?: ConsentAction };

/**
 * 확인 토큰 발급과 1회 사용 검사 (safety/consent.md). 토큰은 32바이트 무작위, 저장은 서버 키로 묶은 해시만.
 * userId, errandId는 그냥 값으로 받는다 (users, errands를 import하지 않는다).
 */
@Injectable()
export class ConsentService implements OnModuleInit {
  constructor(
    @Inject(ConsentRepository) private readonly repo: ConsentRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(JobsService) private readonly jobs: JobsService,
  ) {}

  onModuleInit(): void {
    this.jobs.register("consent.expire", async () => void (await this.expire()), { cron: "* * * * *" });
  }

  /** 카드를 만들 때 cards가 부른다. 토큰 원문은 이 반환값에만 있다 (LLM은 보지 못한다). */
  async issue(input: { userId: string; errandId: string; action: ConsentAction; payloadHash: string }): Promise<{ token: string; expiresAtMs: number }> {
    const token = randomToken(32);
    const expiresAtMs = this.clock.nowMs() + CONSENT_TTL_MS[input.action];
    await this.repo.insertSupersedingOlder({
      id: uuidv7(),
      userId: input.userId,
      errandId: input.errandId,
      action: input.action,
      tokenHash: keyedHash(this.config.sessionSecret, "consent", token),
      payloadHash: input.payloadHash,
      expiresAt: new Date(expiresAtMs),
    }, new Date(this.clock.nowMs()));
    return { token, expiresAtMs };
  }

  /**
   * 검사: 존재, 같은 사용자, 같은 심부름, 같은 해시(지금 서버가 다시 계산한 값), 안 씀, 안 지남. 통과하면 그 자리에서 "사용됨".
   * 다른 사용자, 다른 심부름, 다른 해시는 CONSENT_INVALID, 지남은 CONSENT_EXPIRED, 씀은 CONSENT_USED.
   * 같은 토큰 두 번째는 CONSENT_USED를 던진다 (첫 결과를 돌려주는 멱등은 errand-actions가 맡는다).
   */
  async consume(token: string, input: ConsumeInput): Promise<{ consentId: string; action: ConsentAction }> {
    const tokenHash = keyedHash(this.config.sessionSecret, "consent", token);
    return this.repo.withLockedToken(tokenHash, async (row, markUsed) => {
      if (
        row === undefined ||
        row.userId !== input.userId ||
        row.errandId !== input.errandId ||
        row.payloadHash !== input.payloadHash ||
        (input.action !== undefined && row.action !== input.action)
      ) {
        throw new AppError("CONSENT_INVALID", "확인이 맞지 않는다");
      }
      if (row.usedAt !== null) throw new AppError("CONSENT_USED", "이미 쓴 확인이다");
      const now = this.clock.nowMs();
      if (row.expiresAt.getTime() <= now) throw new AppError("CONSENT_EXPIRED", "확인 시간이 지났다");
      await markUsed(new Date(now));
      return { consentId: row.id, action: row.action as ConsentAction };
    });
  }

  /** 그 심부름에 아직 살아 있는 토큰(카드)이 있나. 같은 일로 사건이 두 번 와도 카드를 두 번 내지 않으려고 본다. */
  async hasLive(errandId: string, action: ConsentAction): Promise<boolean> {
    return this.repo.hasLive(errandId, action, new Date(this.clock.nowMs()));
  }

  /** `consent.expire` 작업: 만료 뒤 보관 시간이 지난 토큰 행을 정리한다. 두 번 돌아도 결과가 같다. */
  async expire(): Promise<number> {
    return this.repo.deleteExpiredBefore(new Date(this.clock.nowMs() - CONSENT_RETENTION_MS));
  }
}
