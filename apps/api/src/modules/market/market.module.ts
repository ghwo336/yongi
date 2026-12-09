import { Module } from "@nestjs/common";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { ErrandsModule } from "../errands/errands.module";
import { CardsModule } from "../cards/cards.module";
import { UsersModule } from "../users/users.module";
import { ChainModule } from "../chain/chain.module";
import { NotificationsModule } from "../notifications/notifications.module";
import { JobsModule } from "../jobs/jobs.module";
import { PeerModule } from "../peer/peer.module";
import { DemoPeersDriver } from "./demo-peers.driver";
import { EscrowOperator } from "./escrow-operator";
import { ESCROW_PORT } from "./escrow-port";
import { MarketController } from "./market.controller";
import { MarketRepository } from "./market.repository";
import { MarketService, PHOTO_STORE } from "./market.service";
import { S3PhotoStore } from "./photo-store";

/** 중고 팔기, 구하기: 매물과 구하기, 짝 찾기, 용이끼리 이야기, 성사가, 거래와 에스크로, 평판. 의존: errands, cards, users, chain, notifications, jobs, peer. */
@Module({
  imports: [ErrandsModule, CardsModule, UsersModule, ChainModule, NotificationsModule, JobsModule, PeerModule],
  controllers: [MarketController],
  providers: [
    MarketRepository,
    MarketService,
    DemoPeersDriver, // 개발 전용: config.demoPeers가 꺼져 있으면 아무것도 등록하지 않는다
    EscrowOperator,
    { provide: ESCROW_PORT, useExisting: EscrowOperator },
    // 사진 저장소 설정(PHOTO_STORE_*)이 없으면 null: 사진 올리기는 설정 없음으로 거절한다
    { provide: PHOTO_STORE, inject: [APP_CONFIG], useFactory: (config: AppConfig) => (config.photoStore === undefined ? null : new S3PhotoStore(config.photoStore)) },
  ],
  exports: [MarketService],
})
export class MarketModule {}
