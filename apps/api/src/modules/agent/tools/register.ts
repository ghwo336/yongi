import { Inject, Injectable } from "@nestjs/common";
import type { OnModuleInit } from "@nestjs/common";
import { CLOCK } from "../../../common/clock";
import type { Clock } from "../../../common/clock";
import { ChatPhotosService } from "../../chat/chat-photos.service";
import { MarketService } from "../../market/market.service";
import { CallsService } from "../../calls/calls.service";
import { CardsService } from "../../cards/cards.service";
import { ErrandActionsService } from "../../errand-actions/errand-actions.service";
import { CalendarService } from "../../connectors/calendar.service";
import { ConnectorsService } from "../../connectors/connectors.service";
import { ErrandsService } from "../../errands/errands.service";
import { APP_CONFIG } from "../../../config/config";
import type { AppConfig } from "../../../config/config";
import { SubscriptionsService } from "../../subscriptions/subscriptions.service";
import { UsersService } from "../../users/users.service";
import { WritesService } from "../../writes/writes.service";
import { buildAgentTools } from "./index";
import { AgentToolRegistry } from "./registry";
import { unknownLimits } from "./get-limits.tool";
import type { LimitsSource, ToolDeps } from "./tool";

/** 한도 읽기 길. agent 모듈이 perms의 읽기(`perms-limits.ts`)로 채운다. `unknownLimitsProvider`는 읽을 길이 없는 시험용이다. */
export const LIMITS_SOURCE = "AGENT_LIMITS_SOURCE";
export const unknownLimitsProvider = { provide: LIMITS_SOURCE, useValue: unknownLimits };

/** 시작할 때 도구를 등록부에 넣는다 (agent-runtime.md: 도구 정의는 `modules/agent/tools/` 한 곳). */
@Injectable()
export class AgentToolsRegistrar implements OnModuleInit {
  constructor(
    @Inject(AgentToolRegistry) private readonly registry: AgentToolRegistry,
    @Inject(ConnectorsService) private readonly connectors: ConnectorsService,
    @Inject(CalendarService) private readonly calendar: CalendarService,
    @Inject(ErrandsService) private readonly errands: ErrandsService,
    @Inject(ErrandActionsService) private readonly errandActions: ErrandActionsService,
    @Inject(CallsService) private readonly calls: CallsService,
    @Inject(MarketService) private readonly market: MarketService,
    @Inject(ChatPhotosService) private readonly chatPhotos: ChatPhotosService,
    @Inject(SubscriptionsService) private readonly subscriptions: SubscriptionsService,
    @Inject(WritesService) private readonly writes: WritesService,
    @Inject(CardsService) private readonly cards: CardsService,
    @Inject(UsersService) private readonly users: UsersService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(LIMITS_SOURCE) private readonly limits: LimitsSource,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** 도구와 이어가기(follow-ups)가 같이 쓰는 서버 모듈들. */
  get deps(): ToolDeps {
    return { connectors: this.connectors, calendar: this.calendar, errands: this.errands, errandActions: this.errandActions, calls: this.calls, market: this.market, chatPhotos: this.chatPhotos, subscriptions: this.subscriptions, writes: this.writes, cards: this.cards, users: this.users, clock: this.clock, limits: this.limits, cardCooldownMs: this.config.agent.cardCooldownSec * 1000 };
  }

  onModuleInit(): void {
    for (const tool of buildAgentTools(this.deps)) this.registry.register(tool);
  }
}
