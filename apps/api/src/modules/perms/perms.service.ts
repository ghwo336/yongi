import { Inject, Injectable } from "@nestjs/common";
import { PaymentService } from "../payment/payment.service";
import { ChainReader } from "../chain/chain-reader";
import { UsersService } from "../users/users.service";
import { CallsService } from "../calls/calls.service";
import { AgentsService } from "../agents/agents.service";
import { SubscriptionsService } from "../subscriptions/subscriptions.service";

/**
 * perms: 서비스 한도, 전역 한 번에 한도, 멈춤: 호출 준비와 판정, 읽기
 * 뼈대 (1a 11번): 의존 주입만 있다. 업무는 `docs/wiki/tech/server/modules/perms.md` 순서대로 채운다.
 */
@Injectable()
export class PermsService {
  constructor(
    @Inject(PaymentService) protected readonly payment: PaymentService,
    @Inject(ChainReader) protected readonly chain: ChainReader,
    @Inject(UsersService) protected readonly users: UsersService,
    @Inject(CallsService) protected readonly calls: CallsService,
    @Inject(AgentsService) protected readonly agents: AgentsService,
    @Inject(SubscriptionsService) protected readonly subscriptions: SubscriptionsService,
  ) {}
}
