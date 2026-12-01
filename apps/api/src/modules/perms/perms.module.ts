import { Module } from "@nestjs/common";
import { PaymentModule } from "../payment/payment.module";
import { ChainModule } from "../chain/chain.module";
import { UsersModule } from "../users/users.module";
import { CallsModule } from "../calls/calls.module";
import { AgentsModule } from "../agents/agents.module";
import { SubscriptionsModule } from "../subscriptions/subscriptions.module";
import { PermsController } from "./perms.controller";
import { PermsService } from "./perms.service";

/** 서비스 한도, 전역 한 번에 한도, 멈춤: 호출 준비와 판정, 읽기. 의존: payment, chain, users, calls, agents, subscriptions. */
@Module({ controllers: [PermsController], imports: [PaymentModule, ChainModule, UsersModule, CallsModule, AgentsModule, SubscriptionsModule], providers: [PermsService], exports: [PermsService] })
export class PermsModule {}
