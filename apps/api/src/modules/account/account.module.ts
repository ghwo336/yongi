import { Module } from "@nestjs/common";
import { PermsModule } from "../perms/perms.module";
import { ErrandsModule } from "../errands/errands.module";
import { AuthModule } from "../auth/auth.module";
import { UsersModule } from "../users/users.module";
import { JobsModule } from "../jobs/jobs.module";
import { MarketModule } from "../market/market.module";
import { AccountController } from "./account.controller";
import { AccountService } from "./account.service";

/** 계정 지우기: 체인 멈춤 서명 준비, 판정, 지우기 사건. 의존: perms, errands, auth, users, jobs, market. */
@Module({ controllers: [AccountController], imports: [PermsModule, ErrandsModule, AuthModule, UsersModule, JobsModule, MarketModule], providers: [AccountService], exports: [AccountService] })
export class AccountModule {}
