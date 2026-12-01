import { Inject, Injectable } from "@nestjs/common";
import { MocksService } from "../mocks/mocks.service";
import { NotificationsService } from "../notifications/notifications.service";
import { JobsService } from "../jobs/jobs.service";

/**
 * connectors: 연결 레지스트리, 호출 감싸기, 서비스 목록, 연결 계정 토큰
 * 뼈대 (1a 11번): 의존 주입만 있다. 업무는 `docs/wiki/tech/server/modules/connectors.md` 순서대로 채운다.
 */
@Injectable()
export class ConnectorsService {
  constructor(
    @Inject(MocksService) protected readonly mocks: MocksService,
    @Inject(NotificationsService) protected readonly notifications: NotificationsService,
    @Inject(JobsService) protected readonly jobs: JobsService,
  ) {}
}
