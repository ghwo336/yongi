import type { OnModuleInit } from "@nestjs/common";
import { Inject, Injectable } from "@nestjs/common";
import { AppError } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { keyedHash, randomToken } from "../../common/crypto";
import { uuidv7 } from "../../common/ids";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import type { DbTx } from "../../db/db.module";
import type { ErrandRow } from "../errands/errands.repository";
import { JobsService } from "../jobs/jobs.service";
import { ConsentRepository } from "./consent.repository";

/** 심부름에 묶이는 행동 (돈 길과 용이끼리 확인). 대상은 `errandId`다. */
export type ErrandConsentAction = "pay" | "call" | "cancel" | "limit" | "peer";
/** 쓰기 확인(Y-34, 일정 만들기)은 심부름이 아니라 `writeId`에 묶이는 행동 `write`다. 돈 길의 토큰으로 쓰지 못하고, 쓰기 토큰으로 돈 길을 열지 못한다. */
export type ConsentAction = ErrandConsentAction | "write";

/** 만료: 결제, 전화, 취소 5분, 한도 10분 (safety/consent.md, 설정값). */
export const CONSENT_TTL_MS: Readonly<Record<ConsentAction, number>> = {
  pay: 5 * 60_000,
  call: 5 * 60_000,
  cancel: 5 * 60_000,
  limit: 10 * 60_000,
  /** 돈 없는 용이끼리 확인 (매물 올리기, 구하기 걸기, 성사 확인). 판매자 확인 기한이 2시간이다 (market.md). */
  peer: 2 * 60 * 60_000,
  /** 쓰기 확인: 카드를 잠깐 두고 읽을 수 있게 10분 (Y-34, Q-93). */
  write: 10 * 60_000,
};

/** 만료된 토큰 행을 지우기 전 남겨 두는 시간. 그 안에는 "만료"와 "이미 씀"을 구별해 답할 수 있다. */
export const CONSENT_RETENTION_MS = 60 * 60_000;

export type ConsumeInput =
  | { userId: string; errandId: string; payloadHash: string; action?: ErrandConsentAction }
  | { userId: string; writeId: string; payloadHash: string; action: "write" };
export type IssueInput =
  | { userId: string; errandId: string; action: ErrandConsentAction; payloadHash: string }
  | { userId: string; writeId: string; action: "write"; payloadHash: string };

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
  async issue(input: IssueInput): Promise<{ token: string; expiresAtMs: number }> {
    const token = randomToken(32);
    const expiresAtMs = this.clock.nowMs() + CONSENT_TTL_MS[input.action];
    await this.repo.insertSupersedingOlder({
      id: uuidv7(),
      userId: input.userId,
      errandId: "errandId" in input ? input.errandId : null,
      writeId: "writeId" in input ? input.writeId : null,
      action: input.action,
      tokenHash: keyedHash(this.config.sessionSecret, "consent", token),
      payloadHash: input.payloadHash,
      expiresAt: new Date(expiresAtMs),
    }, new Date(this.clock.nowMs()));
    return { token, expiresAtMs };
  }

  /**
   * 대상은 행동이 정한다: 심부름 행동은 `errandId`, `write`는 `writeId`. 대상 종류가 다르면(결제 토큰으로 쓰기, 쓰기 토큰으로 결제) 어느 쪽도 CONSENT_INVALID다.
   * 검사: 존재, 같은 사용자, 같은 심부름, 같은 해시(지금 서버가 다시 계산한 값), 안 씀, 안 지남. 통과하면 그 자리에서 "사용됨".
   * 다른 사용자, 다른 심부름, 다른 해시는 CONSENT_INVALID, 지남은 CONSENT_EXPIRED, 씀은 CONSENT_USED.
   * 같은 토큰 두 번째는 CONSENT_USED를 던진다 (첫 결과를 돌려주는 멱등은 errand-actions가 맡는다).
   */
  async consume(token: string, input: ConsumeInput): Promise<{ consentId: string; action: ConsentAction }> {
    const { consentId, action } = await this.consumeThen(token, input, async () => undefined);
    return { consentId, action };
  }

  /**
   * `consume`과 같고, 토큰을 쓴 것으로 적은 같은 트랜잭션(토큰 행 잠금) 안에서 `then`을 한 번 돌린다.
   * `then`은 그 트랜잭션(`tx`)을 받는다: 같이 묶을 DB 갱신은 반드시 이 `tx`로 한다 (다른 연결로 하면 `then` 뒤에 실패해도 되돌려지지 않는다).
   * `then`이 던지거나 이어지는 커밋이 실패하면 토큰 사용도 되돌려진다. 같은 토큰의 다른 누름은 잠금이 풀린 뒤에야 읽으므로 `then`의 결과를 반드시 본다.
   */
  async consumeThen<T>(token: string, input: ConsumeInput, then: (tx: DbTx) => Promise<T>): Promise<{ consentId: string; action: ConsentAction; value: T }> {
    const tokenHash = keyedHash(this.config.sessionSecret, "consent", token);
    return this.repo.withLockedToken(tokenHash, async (row, markUsed, tx) => {
      const sameTarget =
        row !== undefined &&
        ("writeId" in input
          ? row.action === "write" && row.writeId === input.writeId && row.errandId === null
          : row.action !== "write" && row.errandId === input.errandId && row.writeId === null);
      if (
        row === undefined ||
        !sameTarget ||
        row.userId !== input.userId ||
        row.payloadHash !== input.payloadHash ||
        (input.action !== undefined && row.action !== input.action)
      ) {
        throw new AppError("CONSENT_INVALID", "확인이 맞지 않는다");
      }
      if (row.usedAt !== null) throw new AppError("CONSENT_USED", "이미 쓴 확인이다");
      const now = this.clock.nowMs();
      if (row.expiresAt.getTime() <= now) throw new AppError("CONSENT_EXPIRED", "확인 시간이 지났다");
      await markUsed(new Date(now));
      return { consentId: row.id, action: row.action as ConsentAction, value: await then(tx) };
    });
  }

  /** 살아 있는 토큰을 지금 만료시킨다 (이후 누르면 CONSENT_EXPIRED). 카드가 가리키는 내용을 바꾸기 전에 부른다. */
  async expireLive(errandId: string, action: ErrandConsentAction): Promise<number> {
    return this.repo.expireLive(errandId, action, new Date(this.clock.nowMs()));
  }

  /** 결제 카드의 견적을 토큰 만료와 한 트랜잭션에서 바꾼다 (`consent.repository.reviseQuoteGuarded`). ok, 먼저 바뀜(stale), 이미 눌림(pressed). */
  async reviseQuote(args: { errandId: string; expectedQuoteHash: string; payloadHashOf: (row: ErrandRow) => string; quote: unknown; amount: bigint }): Promise<"ok" | "stale" | "pressed"> {
    return this.repo.reviseQuoteGuarded({ ...args, now: new Date(this.clock.nowMs()) });
  }

  /** 그 심부름에 아직 살아 있는 토큰(카드)이 있나. 같은 일로 사건이 두 번 와도 카드를 두 번 내지 않으려고 본다. */
  async hasLive(errandId: string, action: ErrandConsentAction): Promise<boolean> {
    return this.repo.hasLive(errandId, action, new Date(this.clock.nowMs()));
  }

  /** 그 쓰기에 아직 살아 있는 토큰(카드)이 있나. */
  async hasLiveWrite(writeId: string): Promise<boolean> {
    return this.repo.hasLiveWrite(writeId, new Date(this.clock.nowMs()));
  }

  /** 거절(고칠래)한 쓰기의 살아 있는 토큰을 지금 만료시킨다. 이미 쓴 토큰은 그대로 둔다. */
  async expireWrite(writeId: string): Promise<void> {
    await this.repo.expireWrite(writeId, new Date(this.clock.nowMs()));
  }

  /** `consent.expire` 작업: 만료 뒤 보관 시간이 지난 토큰 행을 정리한다. 두 번 돌아도 결과가 같다. */
  async expire(): Promise<number> {
    return this.repo.deleteExpiredBefore(new Date(this.clock.nowMs() - CONSENT_RETENTION_MS));
  }
}
