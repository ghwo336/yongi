import { Inject, Injectable } from "@nestjs/common";
import { UsersService } from "../users/users.service";
import { JobsService } from "../jobs/jobs.service";

/**
 * calls: 전화 사전 검사, 브리지 클라이언트, 번호 목록, 통화 기록, 브리지 사건 받기
 * 뼈대 (1a 11번): 의존 주입만 있다. 업무는 `docs/wiki/tech/server/modules/calls.md` 순서대로 채운다.
 */
@Injectable()
export class CallsService {
  constructor(
    @Inject(UsersService) protected readonly users: UsersService,
    @Inject(JobsService) protected readonly jobs: JobsService,
  ) {}
}
