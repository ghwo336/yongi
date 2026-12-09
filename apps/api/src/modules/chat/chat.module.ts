import { Module } from "@nestjs/common";
import { AgentModule } from "../agent/agent.module";
import { CardsModule } from "../cards/cards.module";
import { JobsModule } from "../jobs/jobs.module";
import { MarketModule } from "../market/market.module";
import { ChatController, ChatPhotoSizeInterceptor } from "./chat.controller";
import { ChatNotifier } from "./chat-notify";
import { ChatPhotosModule } from "./chat-photos.module";
import { ChatStreamHub } from "./chat-stream.hub";
import { ChatRepository } from "./chat.repository";
import { ChatService } from "./chat.service";

/**
 * 대화 저장, 기록, 스트림, 대화 사진 (Y-35). 의존: agent, cards, jobs, market(상대 물음에 하는 답 `replyTo`), chat-photos.
 * 사진 저장소와 사진 서비스는 chat-photos 모듈에 있다 (agent도 매물 사진 복사에 쓴다, chat이 agent를 불러서 따로 뺐다). 사진 저장소는 중고 사진과 같은 저장소 설정(PHOTO_STORE_*)을 쓴다 (새 설정 없음). 자리만 `chat/` 접두사로 나뉜다.
 */
@Module({
  imports: [AgentModule, CardsModule, JobsModule, MarketModule, ChatPhotosModule],
  controllers: [ChatController],
  providers: [
    ChatRepository,
    ChatStreamHub,
    ChatNotifier,
    ChatService,
    ChatPhotoSizeInterceptor,
  ],
  exports: [ChatService],
})
export class ChatModule {}
