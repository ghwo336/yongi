import { Module } from "@nestjs/common";
import { ChainModule } from "../chain/chain.module";
import { ErrandsModule } from "../errands/errands.module";
import { UsersModule } from "../users/users.module";
import { JobsModule } from "../jobs/jobs.module";
import { WalletController } from "./wallet.controller";
import { WalletService } from "./wallet.service";

/** 잔액, 최근 돈 흐름, 테스트넷 채우기. 의존: chain, errands, users, jobs. */
@Module({ controllers: [WalletController], imports: [ChainModule, ErrandsModule, UsersModule, JobsModule], providers: [WalletService], exports: [WalletService] })
export class WalletModule {}
