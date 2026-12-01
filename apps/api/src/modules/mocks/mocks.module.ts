import { Module } from "@nestjs/common";
import { ChainModule } from "../chain/chain.module";
import { JobsModule } from "../jobs/jobs.module";
import { MocksRepository } from "./mocks.repository";
import { MOCK_REFUND_SENDER, viemRefundSender } from "./refund-sender";
import { MocksService } from "./mocks.service";

/** 목 서비스: 스위치, 진행 상태, 목 가게 환불 서명 (테스트넷 전용). 의존: chain, jobs. */
@Module({ imports: [ChainModule, JobsModule], providers: [MocksRepository, MocksService, { provide: MOCK_REFUND_SENDER, useValue: viemRefundSender }], exports: [MocksService] })
export class MocksModule {}
