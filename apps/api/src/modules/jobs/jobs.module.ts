import { Module } from "@nestjs/common";
import { JobsService } from "./jobs.service";

/** 작업 큐와 작업자. 의존이 없다 (structure.md). 다른 모듈이 jobs를 쓴다. */
@Module({ providers: [JobsService], exports: [JobsService] })
export class JobsModule {}
