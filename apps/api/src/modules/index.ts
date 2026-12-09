// 서버 모듈 30개 (structure.md 모듈 표 순서). AppModule이 이 목록을 그대로 import한다.
import { HealthModule } from "./health/health.module";
import { AuthModule } from "./auth/auth.module";
import { PouchiModule } from "./pouchi/pouchi.module";
import { UsersModule } from "./users/users.module";
import { AccountModule } from "./account/account.module";
import { IdentityModule } from "./identity/identity.module";
import { NotificationsModule } from "./notifications/notifications.module";
import { JobsModule } from "./jobs/jobs.module";
import { ChainModule } from "./chain/chain.module";
import { PaymentModule } from "./payment/payment.module";
import { PermsModule } from "./perms/perms.module";
import { AgentsModule } from "./agents/agents.module";
import { WalletModule } from "./wallet/wallet.module";
import { IndexerModule } from "./indexer/indexer.module";
import { MocksModule } from "./mocks/mocks.module";
import { ChatPhotosModule } from "./chat/chat-photos.module";
import { ChatModule } from "./chat/chat.module";
import { AgentModule } from "./agent/agent.module";
import { ErrandsModule } from "./errands/errands.module";
import { CardsModule } from "./cards/cards.module";
import { ErrandActionsModule } from "./errand-actions/errand-actions.module";
import { ConsentModule } from "./consent/consent.module";
import { ConnectorsModule } from "./connectors/connectors.module";
import { SuggestionsModule } from "./suggestions/suggestions.module";
import { SubscriptionsModule } from "./subscriptions/subscriptions.module";
import { CallsModule } from "./calls/calls.module";
import { AdminModule } from "./admin/admin.module";
import { MarketModule } from "./market/market.module";
import { PeerModule } from "./peer/peer.module";
import { WritesModule } from "./writes/writes.module";

export const FEATURE_MODULES = [
  HealthModule,
  AuthModule,
  PouchiModule,
  UsersModule,
  AccountModule,
  IdentityModule,
  NotificationsModule,
  JobsModule,
  ChainModule,
  PaymentModule,
  PermsModule,
  AgentsModule,
  WalletModule,
  IndexerModule,
  MocksModule,
  ChatPhotosModule,
  ChatModule,
  AgentModule,
  ErrandsModule,
  CardsModule,
  ErrandActionsModule,
  ConsentModule,
  ConnectorsModule,
  SuggestionsModule,
  SubscriptionsModule,
  CallsModule,
  AdminModule,
  MarketModule,
  PeerModule,
  WritesModule,
];
