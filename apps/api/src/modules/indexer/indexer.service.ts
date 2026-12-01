import { Inject, Injectable } from "@nestjs/common";
import { ChainReader } from "../chain/chain-reader";
import { ErrandsService } from "../errands/errands.service";
import { JobsService } from "../jobs/jobs.service";

/**
 * indexer: ErrandRouter 이벤트 따라가기
 * 뼈대 (1a 11번): 의존 주입만 있다. 업무는 `docs/wiki/tech/server/modules/indexer.md` 순서대로 채운다.
 */
@Injectable()
export class IndexerService {
  constructor(
    @Inject(ChainReader) protected readonly chain: ChainReader,
    @Inject(ErrandsService) protected readonly errands: ErrandsService,
    @Inject(JobsService) protected readonly jobs: JobsService,
  ) {}
}
