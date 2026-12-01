import { Module } from "@nestjs/common";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { MockPouchiAdapter } from "./mock-pouchi.adapter";
import { POUCHI_PORT } from "./pouchi.port";
import type { PouchiPort } from "./pouchi.port";
import { createSdkClientFactory, realSettings } from "./sdk-client";
import { SdkPouchiAdapter } from "./sdk-pouchi.adapter";

/**
 * PouchiPort 구현 고르기 (POUCHI_ADAPTER): mock은 시험과 개발, beta8은 실제 파우치 서버 SDK(0.5.x, 서버 API는 beta.8과 같다).
 * 조용히 목으로 바꾸지 않는다: beta8인데 설정이 모자라면 뜨지 않는다. 진짜 클라이언트는 처음 쓸 때 만든다 (뜰 때 네트워크 없음).
 * SDK import는 이 모듈 안에서만.
 */
@Module({
  providers: [
    MockPouchiAdapter,
    {
      provide: POUCHI_PORT,
      inject: [APP_CONFIG, CLOCK, MockPouchiAdapter],
      useFactory: (config: AppConfig, clock: Clock, mock: MockPouchiAdapter): PouchiPort => {
        if (config.pouchi.adapter === "mock") return mock;
        const settings = realSettings(config.pouchi);
        return new SdkPouchiAdapter(settings, createSdkClientFactory(settings), () => clock.nowMs(), config.sessionSecret);
      },
    },
  ],
  exports: [POUCHI_PORT, MockPouchiAdapter],
})
export class PouchiModule {}
