import { Inject, Injectable } from "@nestjs/common";
import { AgentService } from "../agent/agent.service";
import { CardsService } from "../cards/cards.service";

/**
 * chat: 대화 메시지 저장, SSE 두 갈래, 기록
 * 뼈대 (1a 11번): 의존 주입만 있다. 업무는 `docs/wiki/tech/server/modules/chat.md` 순서대로 채운다.
 */
@Injectable()
export class ChatService {
  constructor(
    @Inject(AgentService) protected readonly agent: AgentService,
    @Inject(CardsService) protected readonly cards: CardsService,
  ) {}
}
