import { Module } from "@nestjs/common";
import { ConnectorsModule } from "../connectors/connectors.module";
import { ErrandActionsModule } from "../errand-actions/errand-actions.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { JobsModule } from "../jobs/jobs.module";
import { SuggestionsController } from "./suggestions.controller";
import { SuggestionsRepository } from "./suggestions.repository";
import { SuggestionsService } from "./suggestions.service";

/** 먼저 제안 저장과 수락. 의존: connectors, errand-actions, notifications, jobs. */
@Module({
  imports: [ConnectorsModule, ErrandActionsModule, NotificationsModule, JobsModule],
  controllers: [SuggestionsController],
  providers: [SuggestionsRepository, SuggestionsService],
  exports: [SuggestionsService],
})
export class SuggestionsModule {}
