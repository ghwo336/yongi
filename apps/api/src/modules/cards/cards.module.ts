import { Module } from "@nestjs/common";
import { ConsentModule } from "../consent/consent.module";
import { UsersModule } from "../users/users.module";
import { CardsService } from "./cards.service";

/** 화면에 그대로 찍히는 글 만들기. 의존: consent, users. 컨트롤러가 없다 (errands, chat, errand-actions가 부른다). */
@Module({ imports: [ConsentModule, UsersModule], providers: [CardsService], exports: [CardsService] })
export class CardsModule {}
