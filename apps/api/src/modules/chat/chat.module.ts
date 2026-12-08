import { Module } from "@nestjs/common";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { AgentModule } from "../agent/agent.module";
import { CardsModule } from "../cards/cards.module";
import { JobsModule } from "../jobs/jobs.module";
import { S3PhotoStore } from "../market/photo-store";
import { ChatController, ChatPhotoSizeInterceptor } from "./chat.controller";
import { ChatNotifier } from "./chat-notify";
import { ChatPhotosRepository } from "./chat-photos.repository";
import { CHAT_PHOTO_STORE, ChatPhotosService } from "./chat-photos.service";
import { ChatStreamHub } from "./chat-stream.hub";
import { ChatRepository } from "./chat.repository";
import { ChatService } from "./chat.service";

/**
 * 대화 저장, 기록, 스트림, 대화 사진 (Y-35). 의존: agent, cards, jobs.
 * 사진 저장소는 중고 사진과 같은 저장소 설정(PHOTO_STORE_*)을 쓴다 (새 설정 없음). 자리만 `chat/` 접두사로 나뉜다.
 */
@Module({
  imports: [AgentModule, CardsModule, JobsModule],
  controllers: [ChatController],
  providers: [
    ChatRepository,
    ChatPhotosRepository,
    ChatStreamHub,
    ChatNotifier,
    ChatPhotosService,
    ChatService,
    ChatPhotoSizeInterceptor,
    { provide: CHAT_PHOTO_STORE, inject: [APP_CONFIG], useFactory: (config: AppConfig) => (config.photoStore === undefined ? null : new S3PhotoStore(config.photoStore)) },
  ],
  exports: [ChatService],
})
export class ChatModule {}
