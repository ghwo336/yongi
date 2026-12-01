import { Module } from "@nestjs/common";
import { JobsModule } from "../jobs/jobs.module";
import { ConsentRepository } from "./consent.repository";
import { ConsentService } from "./consent.service";

/** 확인 토큰. 의존: jobs. */
@Module({ imports: [JobsModule], providers: [ConsentRepository, ConsentService], exports: [ConsentService] })
export class ConsentModule {}
