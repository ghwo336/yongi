import { Inject, Injectable } from "@nestjs/common";
import { ChainReader } from "../chain/chain-reader";
import { CallsService } from "../calls/calls.service";
import { JobsService } from "../jobs/jobs.service";

/**
 * health: 살아 있음과 의존 상태 (DB, RPC, 브리지, 큐)
 * 뼈대 (1a 11번): 의존 주입만 있다. 업무는 `docs/wiki/tech/server/modules/health.md` 순서대로 채운다.
 */
@Injectable()
export class HealthService {
  constructor(
    @Inject(ChainReader) protected readonly chain: ChainReader,
    @Inject(CallsService) protected readonly calls: CallsService,
    @Inject(JobsService) protected readonly jobs: JobsService,
  ) {}
}
