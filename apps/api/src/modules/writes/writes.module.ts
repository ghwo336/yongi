import { Module } from "@nestjs/common";
import { ConnectorsModule } from "../connectors/connectors.module";
import { ConsentModule } from "../consent/consent.module";
import { WritesController } from "./writes.controller";
import { WritesRepository } from "./writes.repository";
import { WritesService } from "./writes.service";

/** 쓰기 확인 카드와 실행 (일정 만들기). 의존: connectors, consent. 대화 사건은 `chat.publish` 사건으로 올린다 (chat을 import하지 않는다). */
@Module({ imports: [ConnectorsModule, ConsentModule], controllers: [WritesController], providers: [WritesRepository, WritesService], exports: [WritesService] })
export class WritesModule {}
