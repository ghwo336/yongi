import { Inject, Injectable } from "@nestjs/common";
import { AppError } from "@yongi/shared";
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
@Injectable()
export class AccountService {
  constructor(
    @Inject(PermsService) protected readonly perms: PermsService,
    @Inject(ErrandsService) protected readonly errands: ErrandsService,
    @Inject(AuthService) protected readonly auth: AuthService,
    @Inject(UsersService) protected readonly users: UsersService,
    @Inject(JobsService) protected readonly jobs: JobsService,
    @Inject(MarketService) protected readonly market: MarketService,
  ) {}

  /**
   * 지우기 전 검사 (prepare와 DELETE가 둘 다 부른다): 진행 중 심부름이나 진행 중 중고 거래(Y-17, `market.hasOpenDeal`)가 있으면 지우지 않는다.
   * 중고 돈이 에스크로에 묶여 있는 동안 계정(판매자, 구매자)이 사라지면 안 된다. 같은 코드 `ACCOUNT_HAS_RUNNING_ERRAND`.
   */
  async assertDeletable(userId: string): Promise<void> {
    if (await this.errands.hasRunning(userId)) throw new AppError("ACCOUNT_HAS_RUNNING_ERRAND", "진행 중인 심부름이 있어서 계정을 지울 수 없다");
    if (await this.market.hasOpenDeal(userId)) throw new AppError("ACCOUNT_HAS_RUNNING_ERRAND", "진행 중인 중고 거래가 있어서 계정을 지울 수 없다");
  }
}
