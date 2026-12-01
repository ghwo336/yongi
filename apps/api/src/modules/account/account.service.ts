import { Inject, Injectable } from "@nestjs/common";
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
}
