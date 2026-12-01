import { Module } from "@nestjs/common";
import { CardsModule } from "../cards/cards.module";
import { ConsentModule } from "../consent/consent.module";
import { ErrandsModule } from "../errands/errands.module";
import { UsersModule } from "../users/users.module";
import { JobsModule } from "../jobs/jobs.module";
import { BRIDGE_FETCH, BridgeClient } from "./bridge-client";
import { CallEventsController } from "./call-events.controller";
import { CallsController } from "./calls.controller";
import { CallsRepository } from "./calls.repository";
import { CallsService } from "./calls.service";

/** 전화 사전 검사, 브리지 클라이언트, 번호 목록, 통화 기록, 브리지 사건 받기. 의존: users, jobs, errands, cards, consent. */
@Module({
  imports: [UsersModule, JobsModule, ErrandsModule, CardsModule, ConsentModule],
  controllers: [CallsController, CallEventsController],
  providers: [CallsRepository, BridgeClient, { provide: BRIDGE_FETCH, useValue: fetch }, CallsService],
  exports: [CallsService],
})
export class CallsModule {}
