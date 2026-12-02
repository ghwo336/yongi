import { Module } from "@nestjs/common";
import { CardsModule } from "../cards/cards.module";
import { ConsentModule } from "../consent/consent.module";
import { ErrandActionsModule } from "../errand-actions/errand-actions.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { JobsModule } from "../jobs/jobs.module";
import { UsersModule } from "../users/users.module";
import { SubscriptionsController } from "./subscriptions.controller";
import { SubscriptionsRepository } from "./subscriptions.repository";
import { SubscriptionsService } from "./subscriptions.service";

/** 구독 행, 회차 만들기. 의존: errand-actions, notifications, jobs, users, cards, consent. */
@Module({ imports: [ErrandActionsModule, NotificationsModule, JobsModule, UsersModule, CardsModule, ConsentModule], controllers: [SubscriptionsController], providers: [SubscriptionsRepository, SubscriptionsService], exports: [SubscriptionsService] })
export class SubscriptionsModule {}
