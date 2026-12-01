import { Module } from "@nestjs/common";
import { JobsModule } from "../jobs/jobs.module";
import { NotificationsController } from "./notifications.controller";
import { NotificationsRepository } from "./notifications.repository";
import { NotificationsService } from "./notifications.service";
import { MockPushSender, PUSH_SENDER } from "./push-sender";

/** 푸시와 알림 설정. 의존: jobs. PushSender는 1a에 목만 있다 (Expo 구현은 나중, 바꿔 끼우는 토큰). */
@Module({
  imports: [JobsModule],
  controllers: [NotificationsController],
  providers: [NotificationsRepository, NotificationsService, { provide: PUSH_SENDER, useClass: MockPushSender }],
  exports: [NotificationsService, PUSH_SENDER],
})
export class NotificationsModule {}
