import { Module } from "@nestjs/common";
import { MocksModule } from "../mocks/mocks.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { JobsModule } from "../jobs/jobs.module";
import { CalendarService } from "./calendar.service";
import { ConnectionsRepository } from "./connections.repository";
import { ConnectionsService } from "./connections.service";
import { ConnectorsController } from "./connectors.controller";
import { ConnectorsService } from "./connectors.service";
import { FetchGoogleOAuth, GOOGLE_OAUTH } from "./google-oauth";

/** 연결 레지스트리, 호출 감싸기, 서비스 목록, 연결 계정 토큰. 의존: mocks, notifications, jobs. (CLOCK은 전역 CommonModule) */
@Module({
  imports: [MocksModule, NotificationsModule, JobsModule],
  controllers: [ConnectorsController],
  providers: [ConnectorsService, CalendarService, ConnectionsRepository, ConnectionsService, { provide: GOOGLE_OAUTH, useClass: FetchGoogleOAuth }],
  exports: [ConnectorsService, CalendarService],
})
export class ConnectorsModule {}
