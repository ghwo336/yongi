import { Inject, Injectable } from "@nestjs/common";
import { ConnectorsService } from "../connectors/connectors.service";
import { ErrandActionsService } from "../errand-actions/errand-actions.service";
import { NotificationsService } from "../notifications/notifications.service";
import { JobsService } from "../jobs/jobs.service";

/**
 * suggestions: 먼저 제안 규칙, 제안 저장과 수락
 * 뼈대 (1a 11번): 의존 주입만 있다. 업무는 `docs/wiki/tech/server/modules/suggestions.md` 순서대로 채운다.
 */
@Injectable()
export class SuggestionsService {
  constructor(
    @Inject(ConnectorsService) protected readonly connectors: ConnectorsService,
    @Inject(ErrandActionsService) protected readonly errandActions: ErrandActionsService,
    @Inject(NotificationsService) protected readonly notifications: NotificationsService,
    @Inject(JobsService) protected readonly jobs: JobsService,
  ) {}
}
