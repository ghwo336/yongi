import { Module } from "@nestjs/common";
import { ConnectorsModule } from "../connectors/connectors.module";
import { ErrandsModule } from "../errands/errands.module";
import { ErrandActionsModule } from "../errand-actions/errand-actions.module";
import { PermsModule } from "../perms/perms.module";
import { UsersModule } from "../users/users.module";
import { CallsModule } from "../calls/calls.module";
import { MarketModule } from "../market/market.module";
import { PeerModule } from "../peer/peer.module";
import { AgentService } from "./agent.service";

/** LLM 계획 루프, 도구 실행, 말 거르기. 의존: connectors, errands, errand-actions, perms, users, calls, market, peer. */
@Module({ imports: [ConnectorsModule, ErrandsModule, ErrandActionsModule, PermsModule, UsersModule, CallsModule, MarketModule, PeerModule], providers: [AgentService], exports: [AgentService] })
export class AgentModule {}
