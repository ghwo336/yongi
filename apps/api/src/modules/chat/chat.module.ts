import { Module } from "@nestjs/common";
import { AgentModule } from "../agent/agent.module";
import { CardsModule } from "../cards/cards.module";
import { ChatService } from "./chat.service";

/** 대화 메시지 저장, SSE 두 갈래, 기록. 의존: agent, cards. */
@Module({ imports: [AgentModule, CardsModule], providers: [ChatService], exports: [ChatService] })
export class ChatModule {}
