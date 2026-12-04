import { Module } from "@nestjs/common";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { IdentityController } from "./identity.controller";
import { IdentityRepository } from "./identity.repository";
import { IdentityService } from "./identity.service";
import { MAROO_KYC } from "./kyc-client";
import { FetchMarooKyc } from "./kyc-fetch";
import { MockMarooKyc } from "./kyc-mock";
import { KycSessions } from "./kyc-sessions";

/** 본인 인증 (마루 KYC 서버 포트: MAROO_KYC_URL이 있으면 실제, 비면 목). (CLOCK은 전역 CommonModule) */
@Module({
  controllers: [IdentityController],
  providers: [
    IdentityRepository,
    IdentityService,
    KycSessions,
    { provide: MAROO_KYC, inject: [APP_CONFIG], useFactory: (c: AppConfig) => (c.marooKycUrl === undefined ? new MockMarooKyc() : new FetchMarooKyc(c.marooKycUrl)) },
  ],
  exports: [IdentityService],
})
export class IdentityModule {}
