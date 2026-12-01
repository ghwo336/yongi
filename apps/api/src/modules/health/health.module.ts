import { Module } from "@nestjs/common";
import { ChainModule } from "../chain/chain.module";
import { CallsModule } from "../calls/calls.module";
import { JobsModule } from "../jobs/jobs.module";
import { HealthService } from "./health.service";

/** 살아 있음과 의존 상태 (DB, RPC, 브리지, 큐). 의존: chain, calls, jobs. */
@Module({ imports: [ChainModule, CallsModule, JobsModule], providers: [HealthService], exports: [HealthService] })
export class HealthModule {}
