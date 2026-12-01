import { Inject, Injectable } from "@nestjs/common";
import { ErrandsService } from "../errands/errands.service";
import { CardsService } from "../cards/cards.service";
import { ConsentService } from "../consent/consent.service";
import { PaymentService } from "../payment/payment.service";
import { CallsService } from "../calls/calls.service";
import { ConnectorsService } from "../connectors/connectors.service";
import { UsersService } from "../users/users.service";
import { NotificationsService } from "../notifications/notifications.service";
import { JobsService } from "../jobs/jobs.service";
import { MarketService } from "../market/market.service";

/**
 * errand-actions: 심부름에 대한 사용자 행동의 순서: 초안, 확인, 판정, 거절, 취소, 답
 * 뼈대 (1a 11번): 의존 주입만 있다. 업무는 `docs/wiki/tech/server/modules/errand-actions.md` 순서대로 채운다.
 */
@Injectable()
export class ErrandActionsService {
  constructor(
    @Inject(ErrandsService) protected readonly errands: ErrandsService,
    @Inject(CardsService) protected readonly cards: CardsService,
    @Inject(ConsentService) protected readonly consent: ConsentService,
    @Inject(PaymentService) protected readonly payment: PaymentService,
    @Inject(CallsService) protected readonly calls: CallsService,
    @Inject(ConnectorsService) protected readonly connectors: ConnectorsService,
    @Inject(UsersService) protected readonly users: UsersService,
    @Inject(NotificationsService) protected readonly notifications: NotificationsService,
    @Inject(JobsService) protected readonly jobs: JobsService,
    @Inject(MarketService) protected readonly market: MarketService,
  ) {}
}
