import { Inject, Injectable } from "@nestjs/common";
import type { OnModuleInit } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import { AppError } from "@yongi/shared";
import type { SignStep } from "@yongi/shared";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent } from "../../common/events";
import { PermsService } from "../perms/perms.service";
import { ErrandsService } from "../errands/errands.service";
import { AuthService } from "../auth/auth.service";
import { UsersService } from "../users/users.service";
import { JobsService } from "../jobs/jobs.service";
import { MarketService } from "../market/market.service";

/**
 * account: 계정 지우기: 체인 멈춤 서명 준비, 판정, 지우기 사건
 * 뼈대 (1a 11번): 의존 주입만 있다. 업무는 `docs/wiki/tech/server/modules/account.md` 순서대로 채운다.
 */
/** 계정 지우기 작업 (키 userId). */
export const JOB_ACCOUNT_PURGE = "account.purge";
/** 계정 지우기가 진행 중인 일에 막힐 때 사용자에게 보이는 글 (DR-45, Q-34). */
export const RUNNING_ERRAND_MESSAGE = "아직 끝나지 않은 심부름이 있어요. 끝난 뒤에 지울 수 있어요.";

@Injectable()
export class AccountService implements OnModuleInit {
  constructor(
    @Inject(PermsService) protected readonly perms: PermsService,
    @Inject(ErrandsService) protected readonly errands: ErrandsService,
    @Inject(AuthService) protected readonly auth: AuthService,
    @Inject(UsersService) protected readonly users: UsersService,
    @Inject(JobsService) protected readonly jobs: JobsService,
    @Inject(MarketService) protected readonly market: MarketService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
  ) {}

  onModuleInit(): void {
    // 지우기는 작업으로 돌려 실패해도 다시 한다 (처리기 하나라도 실패하면 작업이 재시도). 사용자 행은 맨 마지막
    this.jobs.register<{ userId: string }>(JOB_ACCOUNT_PURGE, async (p) => this.purge(p.userId));
  }

  /** `POST /me/delete/prepare`: 지울 수 있으면 체인 멈춤 서명 (서버 멈춤은 켜지 않는다). */
  async prepareDelete(userId: string, idempotencyKey?: string): Promise<SignStep> {
    await this.assertDeletable(userId);
    return this.perms.buildPauseSign(userId, idempotencyKey);
  }

  /**
   * `DELETE /me`: 체인 멈춤을 판정하고(확인 전에는 아무것도 지우지 않는다), 진행 중인 것을 한 번 더 보고, 세션을 모두 거두고, 지우기 작업을 넣는다.
   * 응답은 여기까지 (작업은 뒤에서 돈다). 같은 작업 키(userId)라 두 번 눌러도 한 번이다.
   */
  async deleteAccount(userId: string): Promise<void> {
    await this.perms.judgePause(userId);
    await this.assertDeletable(userId);
    await this.auth.revokeAll(userId);
    await this.jobs.enqueue(JOB_ACCOUNT_PURGE, userId, { userId });
  }

  /** `account.purge` 작업: `account.deleted`를 모든 처리기가 끝내길 기다린 뒤 사용자 행을 지운다. 처리기가 하나라도 실패하면 던져 재시도한다. */
  async purge(userId: string): Promise<void> {
    await this.events.emitAsync(EVENTS.accountDeleted, { userId } satisfies AccountDeletedEvent);
    await this.users.remove(userId);
  }

  /**
   * 지우기 전 검사 (prepare와 DELETE가 둘 다 부른다): 진행 중 심부름이나 진행 중 중고 거래(Y-17, `market.hasOpenDeal`)가 있으면 지우지 않는다.
   * 중고 돈이 에스크로에 묶여 있는 동안 계정(판매자, 구매자)이 사라지면 안 된다. 같은 코드 `ACCOUNT_HAS_RUNNING_ERRAND`.
   */
  async assertDeletable(userId: string): Promise<void> {
    if (await this.errands.hasRunning(userId)) throw new AppError("ACCOUNT_HAS_RUNNING_ERRAND", RUNNING_ERRAND_MESSAGE);
    if (await this.market.hasOpenDeal(userId)) throw new AppError("ACCOUNT_HAS_RUNNING_ERRAND", RUNNING_ERRAND_MESSAGE);
  }
}
