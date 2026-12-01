import { Module } from "@nestjs/common";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { MockPouchiAdapter } from "./mock-pouchi.adapter";
import { POUCHI_PORT } from "./pouchi.port";
import type { PouchiPort } from "./pouchi.port";

/**
 * PouchiPort 구현 고르기 (POUCHI_ADAPTER). 1a는 mock만 있다. beta8은 실기기 스파이크(N2) 뒤 1b에서 만든다:
 * 지금 beta8을 고르면 조용히 목으로 바꾸지 않고 뜨지 않는다. SDK import는 이 모듈 안에서만.
 */
@Module({
  providers: [
    MockPouchiAdapter,
    {
      provide: POUCHI_PORT,
      inject: [APP_CONFIG, MockPouchiAdapter],
      useFactory: (config: AppConfig, mock: MockPouchiAdapter): PouchiPort => {
        if (config.pouchi.adapter === "mock") return mock;
        throw new Error("POUCHI_ADAPTER=beta8 구현은 아직 없다 (1b). 지금은 mock만 쓴다.");
      },
    },
  ],
  exports: [POUCHI_PORT, MockPouchiAdapter],
})
export class PouchiModule {}
