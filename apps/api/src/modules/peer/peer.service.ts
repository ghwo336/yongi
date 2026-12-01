import { Inject, Injectable } from "@nestjs/common";
import { UsersService } from "../users/users.service";

/**
 * peer: 용이끼리 공통 틀: 템플릿 등록, 용이끼리 이야기 저장과 거르기, 상대에게 보이는 모습, 막기
 * 뼈대 (1a 11번): 의존 주입만 있다. 업무는 `docs/wiki/tech/server/modules/peer.md` 순서대로 채운다.
 */
@Injectable()
export class PeerService {
  constructor(
    @Inject(UsersService) protected readonly users: UsersService,
  ) {}
}
