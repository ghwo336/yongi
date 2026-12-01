import { Module } from "@nestjs/common";
import { CallsModule } from "../calls/calls.module";
import { MocksModule } from "../mocks/mocks.module";
import { MarketModule } from "../market/market.module";
import { AdminController } from "./admin.controller";
import { AdminRepository } from "./admin.repository";
import { AdminService } from "./admin.service";

/** 운영자: 번호 목록, 목 서비스 스위치. 의존: calls, mocks, market. */
@Module({ imports: [CallsModule, MocksModule, MarketModule], controllers: [AdminController], providers: [AdminRepository, AdminService], exports: [AdminService] })
export class AdminModule {}
