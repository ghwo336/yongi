import { Module } from "@nestjs/common";
import { APP_CONFIG } from "../../config/config";
import type { AppConfig } from "../../config/config";
import { JobsModule } from "../jobs/jobs.module";
import { S3PhotoStore } from "../market/photo-store";
import { ChatPhotosRepository } from "./chat-photos.repository";
import { CHAT_PHOTO_STORE, ChatPhotosService } from "./chat-photos.service";

/**
 * 대화 사진 저장과 서비스 (Y-35). chat 모듈과 agent 모듈(draft_listing이 대화 사진을 매물 사진으로 복사)이 같이 쓴다. 의존: jobs.
 * chat이 agent를 불러서 (chat -> agent) agent가 chat을 부르면 돌고 돌기 때문에, 사진만 따로 뺐다.
 * 사진 저장소는 중고 사진과 같은 설정(PHOTO_STORE_*)을 쓴다.
 */
@Module({
  imports: [JobsModule],
  providers: [
    ChatPhotosRepository,
    ChatPhotosService,
    { provide: CHAT_PHOTO_STORE, inject: [APP_CONFIG], useFactory: (config: AppConfig) => (config.photoStore === undefined ? null : new S3PhotoStore(config.photoStore)) },
  ],
  exports: [ChatPhotosService, ChatPhotosRepository],
})
export class ChatPhotosModule {}
