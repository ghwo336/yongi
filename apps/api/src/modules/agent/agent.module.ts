import { Module } from "@nestjs/common";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { CallsModule } from "../calls/calls.module";
import { ConnectorsModule } from "../connectors/connectors.module";
import { ErrandActionsModule } from "../errand-actions/errand-actions.module";
import { ErrandsModule } from "../errands/errands.module";
import { MarketModule } from "../market/market.module";
import { PeerModule } from "../peer/peer.module";
import { PermsModule } from "../perms/perms.module";
import { UsersModule } from "../users/users.module";
import { AgentService } from "./agent.service";
import { LLM_PROVIDER } from "./llm/llm-provider";
import type { LlmProvider } from "./llm/llm-provider";
import { RecordedLlmProvider } from "./llm/recorded-llm.provider";

/**
 * LLM 계획 루프와 도구. 의존: connectors, errands, errand-actions, perms, users, calls, market, peer.
 * LlmProvider는 LLM_PROVIDER 설정이 고른다 (지금은 recorded 하나, 허용 값 밖이면 config가 이미 뜨지 않는다).
 */
@Module({
  imports: [ConnectorsModule, ErrandsModule, ErrandActionsModule, PermsModule, UsersModule, CallsModule, MarketModule, PeerModule],
  providers: [
    AgentService,
    {
      provide: LLM_PROVIDER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig): LlmProvider => {
        if (config.llm.provider === "recorded") return new RecordedLlmProvider();
        throw new Error("지원하지 않는 LLM_PROVIDER: " + String(config.llm.provider));
      },
    },
  ],
  exports: [AgentService],
})
export class AgentModule {}
