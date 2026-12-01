import { Inject, Injectable } from "@nestjs/common";
import { ErrandActionsService } from "../errand-actions/errand-actions.service";
import { NotificationsService } from "../notifications/notifications.service";
import { JobsService } from "../jobs/jobs.service";

/**
 * subscriptions: 구독 행, 회차 만들기
 * 뼈대 (1a 11번): 의존 주입만 있다. 업무는 `docs/wiki/tech/server/modules/subscriptions.md` 순서대로 채운다.
 */
@Injectable()
export class SubscriptionsService {
  constructor(
    @Inject(ErrandActionsService) protected readonly errandActions: ErrandActionsService,
    @Inject(NotificationsService) protected readonly notifications: NotificationsService,
    @Inject(JobsService) protected readonly jobs: JobsService,
  ) {}
}
