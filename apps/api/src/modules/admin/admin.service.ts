import { Inject, Injectable } from "@nestjs/common";
import { CallsService } from "../calls/calls.service";
import { MocksService } from "../mocks/mocks.service";
import { MarketService } from "../market/market.service";

/**
 * admin: 운영자: 번호 목록, 목 서비스 스위치
 * 뼈대 (1a 11번): 의존 주입만 있다. 업무는 `docs/wiki/tech/server/modules/admin.md` 순서대로 채운다.
 */
@Injectable()
export class AdminService {
  constructor(
    @Inject(CallsService) protected readonly calls: CallsService,
    @Inject(MocksService) protected readonly mocks: MocksService,
    @Inject(MarketService) protected readonly market: MarketService,
  ) {}
}
