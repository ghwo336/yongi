import { Module } from "@nestjs/common";
import { ErrandActionsModule } from "../errand-actions/errand-actions.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { JobsModule } from "../jobs/jobs.module";
import { SubscriptionsService } from "./subscriptions.service";

/** 구독 행, 회차 만들기. 의존: errand-actions, notifications, jobs. */
@Module({ imports: [ErrandActionsModule, NotificationsModule, JobsModule], providers: [SubscriptionsService], exports: [SubscriptionsService] })
export class SubscriptionsModule {}
