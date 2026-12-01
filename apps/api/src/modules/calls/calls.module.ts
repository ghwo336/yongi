import { Module } from "@nestjs/common";
import { UsersModule } from "../users/users.module";
import { JobsModule } from "../jobs/jobs.module";
import { CallsService } from "./calls.service";

/** 전화 사전 검사, 브리지 클라이언트, 번호 목록, 통화 기록, 브리지 사건 받기. 의존: users, jobs. */
@Module({ imports: [UsersModule, JobsModule], providers: [CallsService], exports: [CallsService] })
export class CallsModule {}
