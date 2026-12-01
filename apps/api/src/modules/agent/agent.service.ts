import { Inject, Injectable } from "@nestjs/common";
import { ConnectorsService } from "../connectors/connectors.service";
import { ErrandsService } from "../errands/errands.service";
import { ErrandActionsService } from "../errand-actions/errand-actions.service";
import { PermsService } from "../perms/perms.service";
import { UsersService } from "../users/users.service";
import { CallsService } from "../calls/calls.service";
import { MarketService } from "../market/market.service";
import { PeerService } from "../peer/peer.service";
import { LLM_PROVIDER } from "./llm/llm-provider";
import type { LlmProvider } from "./llm/llm-provider";

/**
 * agent: LLM 계획 루프, 도구 실행, 말 거르기
 * 뼈대 (1a 11번): 의존 주입만 있다. 업무는 `docs/wiki/tech/server/modules/agent.md` 순서대로 채운다.
 */
@Injectable()
export class AgentService {
  constructor(
    @Inject(ConnectorsService) protected readonly connectors: ConnectorsService,
    @Inject(ErrandsService) protected readonly errands: ErrandsService,
    @Inject(ErrandActionsService) protected readonly errandActions: ErrandActionsService,
    @Inject(PermsService) protected readonly perms: PermsService,
    @Inject(UsersService) protected readonly users: UsersService,
    @Inject(CallsService) protected readonly calls: CallsService,
    @Inject(MarketService) protected readonly market: MarketService,
    @Inject(PeerService) protected readonly peer: PeerService,
    @Inject(LLM_PROVIDER) protected readonly llm: LlmProvider,
  ) {}
}
