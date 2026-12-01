import { Module } from "@nestjs/common";
import { AgentModule } from "../agent/agent.module";
import { CardsModule } from "../cards/cards.module";
import { ChatController } from "./chat.controller";
import { ChatNotifier } from "./chat-notify";
import { ChatStreamHub } from "./chat-stream.hub";
import { ChatRepository } from "./chat.repository";
import { ChatService } from "./chat.service";

/** 대화 저장, 기록, 스트림. 의존: agent, cards. */
@Module({ imports: [AgentModule, CardsModule], controllers: [ChatController], providers: [ChatRepository, ChatStreamHub, ChatNotifier, ChatService], exports: [ChatService] })
export class ChatModule {}
