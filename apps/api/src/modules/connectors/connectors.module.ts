import { Module } from "@nestjs/common";
import { MocksModule } from "../mocks/mocks.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { JobsModule } from "../jobs/jobs.module";
import { ConnectorsService } from "./connectors.service";

/** 연결 레지스트리, 호출 감싸기, 서비스 목록, 연결 계정 토큰. 의존: mocks, notifications, jobs. (CLOCK은 전역 CommonModule) */
@Module({ imports: [MocksModule, NotificationsModule, JobsModule], providers: [ConnectorsService], exports: [ConnectorsService] })
export class ConnectorsModule {}
