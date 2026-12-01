import { Module } from "@nestjs/common";
import { ErrandsModule } from "../errands/errands.module";
import { CardsModule } from "../cards/cards.module";
import { UsersModule } from "../users/users.module";
import { ChainModule } from "../chain/chain.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { JobsModule } from "../jobs/jobs.module";
import { PeerModule } from "../peer/peer.module";
import { MarketService } from "./market.service";

/** 중고 팔기, 구하기: 매물과 구하기, 짝 찾기, 용이끼리 이야기, 성사가, 거래와 에스크로, 평판. 의존: errands, cards, users, chain, notifications, jobs, peer. */
@Module({ imports: [ErrandsModule, CardsModule, UsersModule, ChainModule, NotificationsModule, JobsModule, PeerModule], providers: [MarketService], exports: [MarketService] })
export class MarketModule {}
