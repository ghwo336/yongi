import { Inject, Injectable } from "@nestjs/common";
import { ErrandsService } from "../errands/errands.service";
import { CardsService } from "../cards/cards.service";
import { UsersService } from "../users/users.service";
import { ChainReader } from "../chain/chain-reader";
import { NotificationsService } from "../notifications/notifications.service";
import { JobsService } from "../jobs/jobs.service";
import { PeerService } from "../peer/peer.service";

/**
 * market: 중고 팔기, 구하기: 매물과 구하기, 짝 찾기, 용이끼리 이야기, 성사가, 거래와 에스크로, 평판
 * 뼈대 (1a 11번): 의존 주입만 있다. 업무는 `docs/wiki/tech/server/modules/market.md` 순서대로 채운다.
 */
@Injectable()
export class MarketService {
  constructor(
    @Inject(ErrandsService) protected readonly errands: ErrandsService,
    @Inject(CardsService) protected readonly cards: CardsService,
    @Inject(UsersService) protected readonly users: UsersService,
    @Inject(ChainReader) protected readonly chain: ChainReader,
    @Inject(NotificationsService) protected readonly notifications: NotificationsService,
    @Inject(JobsService) protected readonly jobs: JobsService,
    @Inject(PeerService) protected readonly peer: PeerService,
  ) {}
}
