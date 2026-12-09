import { Module } from "@nestjs/common";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { CallsModule } from "../calls/calls.module";
import { CardsModule } from "../cards/cards.module";
import { ChatPhotosModule } from "../chat/chat-photos.module";
import { ConnectorsModule } from "../connectors/connectors.module";
import { ErrandActionsModule } from "../errand-actions/errand-actions.module";
import { ErrandsModule } from "../errands/errands.module";
import { MarketModule } from "../market/market.module";
import { PeerModule } from "../peer/peer.module";
import { PermsModule } from "../perms/perms.module";
import { PermsService } from "../perms/perms.service";
import { SubscriptionsModule } from "../subscriptions/subscriptions.module";
import { UsersModule } from "../users/users.module";
import { WritesModule } from "../writes/writes.module";
import { AgentFollowUps } from "./follow-ups";
import { AgentService } from "./agent.service";
import { LLM_PROVIDER } from "./llm/llm-provider";
import type { LlmProvider } from "./llm/llm-provider";
import { OpenAiLlmProvider } from "./llm/openai-llm.provider";
import { RecordedLlmProvider } from "./llm/recorded-llm.provider";
import { AgentToolRegistry } from "./tools/registry";
import { permsLimitsSource } from "./tools/perms-limits";
import { AgentToolsRegistrar, LIMITS_SOURCE } from "./tools/register";

/**
 * LLM 계획 루프와 도구. 의존: connectors, errands, errand-actions, perms, users, calls, market, peer, cards, subscriptions, writes, chat-photos.
 * LlmProvider는 LLM_PROVIDER 설정이 고른다 (recorded, openai. 허용 값 밖이면 config가 이미 뜨지 않는다).
 */
@Module({
  imports: [ConnectorsModule, ErrandsModule, ErrandActionsModule, PermsModule, UsersModule, CallsModule, MarketModule, PeerModule, CardsModule, SubscriptionsModule, WritesModule, ChatPhotosModule],
  providers: [
    AgentService,
    AgentToolRegistry,
    AgentToolsRegistrar,
    AgentFollowUps,
    // get_limits는 perms가 체인에서 읽은 값을 쓴다 (못 읽으면 known:false)
    { provide: LIMITS_SOURCE, inject: [PermsService], useFactory: (perms: PermsService) => permsLimitsSource(perms) },
    {
      provide: LLM_PROVIDER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): LlmProvider => {
        if (config.llm.provider === "recorded") return new RecordedLlmProvider();
        if (config.llm.provider === "openai") {
          // 키와 모델은 설정이 이미 확인했다 (LLM_PROVIDER가 recorded가 아니면 필수)
          const { apiKey, model, reasoningEffort, maxOutputTokens } = config.llm;
          if (apiKey === undefined || model === undefined) throw new Error("LLM_API_KEY, LLM_MODEL이 필요하다");
          return new OpenAiLlmProvider({ apiKey, model, reasoningEffort, maxOutputTokens });
        }
        throw new Error("지원하지 않는 LLM_PROVIDER: " + String(config.llm.provider));
      },
    },
  ],
  exports: [AgentService],
})
export class AgentModule {}
