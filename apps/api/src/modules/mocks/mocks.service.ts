import { Inject, Injectable } from "@nestjs/common";
import { ChainReader } from "../chain/chain-reader";
import { JobsService } from "../jobs/jobs.service";

/**
 * mocks: 목 서비스: 스위치, 진행 상태, 목 가게 환불 서명 (테스트넷 전용)
 * 뼈대 (1a 11번): 의존 주입만 있다. 업무는 `docs/wiki/tech/server/modules/mocks.md` 순서대로 채운다.
 */
@Injectable()
export class MocksService {
  constructor(
    @Inject(ChainReader) protected readonly chain: ChainReader,
    @Inject(JobsService) protected readonly jobs: JobsService,
  ) {}
}
