import { Module } from "@nestjs/common";
import { ErrandActionsModule } from "../errand-actions/errand-actions.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { JobsModule } from "../jobs/jobs.module";
import { UsersModule } from "../users/users.module";
import { SubscriptionsRepository } from "./subscriptions.repository";
import { SubscriptionsService } from "./subscriptions.service";

/** 구독 행, 회차 만들기. 의존: errand-actions, notifications, jobs, users. */
@Module({ imports: [ErrandActionsModule, NotificationsModule, JobsModule, UsersModule], providers: [SubscriptionsRepository, SubscriptionsService], exports: [SubscriptionsService] })
export class SubscriptionsModule {}
