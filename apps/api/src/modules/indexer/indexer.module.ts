import { Module } from "@nestjs/common";
import { ChainModule } from "../chain/chain.module";
import { ErrandsModule } from "../errands/errands.module";
import { JobsModule } from "../jobs/jobs.module";
import { IndexerRepository } from "./indexer.repository";
import { IndexerService } from "./indexer.service";

/** ErrandRouter 이벤트 따라가기. 의존: chain, errands, jobs. */
@Module({ imports: [ChainModule, ErrandsModule, JobsModule], providers: [IndexerRepository, IndexerService], exports: [IndexerService] })
export class IndexerModule {}
