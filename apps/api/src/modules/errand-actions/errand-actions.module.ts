import { Module } from "@nestjs/common";
import { AgentsModule } from "../agents/agents.module";
import { ErrandsModule } from "../errands/errands.module";
import { CardsModule } from "../cards/cards.module";
import { ConsentModule } from "../consent/consent.module";
import { PaymentModule } from "../payment/payment.module";
import { CallsModule } from "../calls/calls.module";
import { ConnectorsModule } from "../connectors/connectors.module";
import { UsersModule } from "../users/users.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { JobsModule } from "../jobs/jobs.module";
import { MarketModule } from "../market/market.module";
import { ErrandActionsController } from "./errand-actions.controller";
import { ErrandActionsService } from "./errand-actions.service";

/** 심부름에 대한 사용자 행동의 순서: 초안, 확인, 판정, 거절, 취소, 답. 의존: errands, cards, consent, payment, calls, connectors, users, notifications, jobs, market. */
@Module({ controllers: [ErrandActionsController], imports: [AgentsModule, ErrandsModule, CardsModule, ConsentModule, PaymentModule, CallsModule, ConnectorsModule, UsersModule, NotificationsModule, JobsModule, MarketModule], providers: [ErrandActionsService], exports: [ErrandActionsService] })
export class ErrandActionsModule {}
