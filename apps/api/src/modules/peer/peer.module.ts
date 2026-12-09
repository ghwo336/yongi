import { Module } from "@nestjs/common";
import { UsersModule } from "../users/users.module";
import { PeerController } from "./peer.controller";
import { PeerFeed } from "./peer-feed";
import { PeerRepository } from "./peer.repository";
import { PeerService } from "./peer.service";

/** 용이끼리 공통 틀: 템플릿 등록, 용이끼리 이야기 저장과 거르기, 상대에게 보이는 모습, 막기. 의존: users. */
@Module({ imports: [UsersModule], controllers: [PeerController], providers: [PeerRepository, PeerService, PeerFeed], exports: [PeerService] })
export class PeerModule {}
