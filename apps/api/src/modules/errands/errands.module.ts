import { Module } from "@nestjs/common";
import { CardsModule } from "../cards/cards.module";
import { ErrandsController } from "./errands.controller";
import { ErrandsRepository } from "./errands.repository";
import { ErrandsService } from "./errands.service";

/** 심부름 상태 기계와 읽기. 의존: cards. 상태 이동은 이 모듈의 applyEvent 하나뿐. */
@Module({ imports: [CardsModule], controllers: [ErrandsController], providers: [ErrandsRepository, ErrandsService], exports: [ErrandsService] })
export class ErrandsModule {}
