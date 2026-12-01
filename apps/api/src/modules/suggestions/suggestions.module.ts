import { Module } from "@nestjs/common";
import { ConnectorsModule } from "../connectors/connectors.module";
import { ErrandActionsModule } from "../errand-actions/errand-actions.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { JobsModule } from "../jobs/jobs.module";
import { SuggestionsService } from "./suggestions.service";

/** 먼저 제안 규칙, 제안 저장과 수락. 의존: connectors, errand-actions, notifications, jobs. */
@Module({ imports: [ConnectorsModule, ErrandActionsModule, NotificationsModule, JobsModule], providers: [SuggestionsService], exports: [SuggestionsService] })
export class SuggestionsModule {}
