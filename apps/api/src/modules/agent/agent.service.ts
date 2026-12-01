import { Inject, Injectable, Logger } from "@nestjs/common";
import { AppError } from "@yongi/shared";
import { ConnectorsService } from "../connectors/connectors.service";
import { ErrandsService } from "../errands/errands.service";
import { ErrandActionsService } from "../errand-actions/errand-actions.service";
import { PermsService } from "../perms/perms.service";
import { UsersService } from "../users/users.service";
import { CallsService } from "../calls/calls.service";
import { MarketService } from "../market/market.service";
import { PeerService } from "../peer/peer.service";
import { LLM_PROVIDER } from "./llm/llm-provider";
import type { LlmMessage, LlmProvider } from "./llm/llm-provider";
import { DashFilter } from "./output-filter";
import { buildSystemPrompt } from "./prompts/system.ko";

/** 에이전트 차례를 여는 이유 (agent-runtime.md "확장 지점"). 지금은 사용자 말 하나. 사건 trigger는 뒤 단계가 더한다. */
export type AgentTrigger = { kind: "user_message"; text: string };
/** 차례가 내보내는 것. 지금은 글 조각뿐이다 (카드와 심부름 사건은 도구가 붙을 때 더한다). */
export type AgentTurnEvent = { type: "token"; text: string };

/**
 * agent: LLM 계획 루프, 도구 실행, 말 거르기
 * 지금은 대화만 하는 한 차례(`runTurn`)가 있다: 도구 없음, 말 거르기와 토큰 상한은 아직 없다.
 * 나머지 업무는 `docs/wiki/tech/server/modules/agent.md` 순서대로 채운다.
 */
@Injectable()
export class AgentService {
  private readonly logger = new Logger("Agent");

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

  /**
   * 에이전트 한 차례 (입구는 이 하나, Y-16). `history`는 이 말 앞의 최근 대화 (chat이 골라 준다, 이 말은 안 들어 있다).
   * 모델에는 시스템 프롬프트(용이 이름과 종만)와 대화 글만 간다. 도구는 주지 않는다 (CLAUDE.md 3).
   */
  async *runTurn(userId: string, trigger: AgentTrigger, history: readonly LlmMessage[]): AsyncGenerator<AgentTurnEvent> {
    const user = await this.users.get(userId);
    const system = buildSystemPrompt({ yongiName: user.yongiName, species: user.species as "forest" | "water" | "flower" | "star" | null });
    const messages: LlmMessage[] = [...history, { role: "user", content: trigger.text }];
    const filter = new DashFilter();
    try {
      for await (const chunk of this.llm.stream({ system, messages, tools: [] })) {
        if (chunk.type === "text") {
          const text = filter.push(chunk.text);
          if (text !== "") yield { type: "token", text };
        } else if (chunk.type === "tool_call") {
          throw new AppError("INTERNAL", "이 차례에는 도구가 없다");
        } else {
          // 쓴 토큰 수만 적는다 (글은 적지 않는다). 하루 상한(llm_usage)은 아직 없다.
          this.logger.log("llm 사용 user=" + userId + " prompt=" + (chunk.usage?.promptTokens ?? "?") + " completion=" + (chunk.usage?.completionTokens ?? "?") + " finish=" + (chunk.finishReason ?? "?"));
          if (chunk.finishReason === "length" || chunk.finishReason === "content_filter") this.logger.warn("llm 답이 온전하지 않다 finish=" + chunk.finishReason);
        }
      }
    } catch (error) {
      // 공급자 오류는 상태 번호와 공급자 코드 이름만 들어 있다 (키, 글 없음). 429 insufficient_quota 같은 것이 로그에 보이게.
      if (error instanceof AppError) this.logger.warn("llm 오류 " + error.code + ": " + error.message);
      throw error;
    }
    const rest = filter.flush();
    if (rest !== "") yield { type: "token", text: rest };
  }
}
