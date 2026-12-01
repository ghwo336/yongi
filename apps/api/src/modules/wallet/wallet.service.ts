import { Inject, Injectable } from "@nestjs/common";
import { ChainReader } from "../chain/chain-reader";
import { ErrandsService } from "../errands/errands.service";
import { UsersService } from "../users/users.service";
import { JobsService } from "../jobs/jobs.service";

/**
 * wallet: 잔액, 최근 돈 흐름, 테스트넷 채우기
 * 뼈대 (1a 11번): 의존 주입만 있다. 업무는 `docs/wiki/tech/server/modules/wallet.md` 순서대로 채운다.
 */
@Injectable()
export class WalletService {
  constructor(
    @Inject(ChainReader) protected readonly chain: ChainReader,
    @Inject(ErrandsService) protected readonly errands: ErrandsService,
    @Inject(UsersService) protected readonly users: UsersService,
    @Inject(JobsService) protected readonly jobs: JobsService,
  ) {}
}
