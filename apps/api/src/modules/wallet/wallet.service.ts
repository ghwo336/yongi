import { Inject, Injectable } from "@nestjs/common";
import { EventEmitter2 } from "@nestjs/event-emitter";
import type { Address, WalletTx, WalletView } from "@yongi/shared";
import { AppError, formatDayLabel, formatKstTime, formatWon } from "@yongi/shared";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { EVENTS } from "../../common/events";
import type { WalletFundedEvent } from "../../common/events";
import { shortHex } from "../../common/short-hex";
import { StoredQuoteSchema } from "../cards/errand-record";
import { moneyTitle } from "../cards/live-card";
import { ChainReader } from "../chain/chain-reader";
import { ErrandsService } from "../errands/errands.service";
import { JobsService } from "../jobs/jobs.service";
import { UsersService } from "../users/users.service";

/** 최근 돈 흐름에 싣는 개수. */
const RECENT_LIMIT = 20;

/**
 * 잔액과 최근 돈 흐름 (wallet.md). 읽기만 한다: 송금도, 서버 지갑도 없다 (CLAUDE.md 2).
 * 최근 돈 흐름은 심부름의 결제, 환불 사건이다. 체인에서 읽은 "들어온 돈"(테스트 돈 받기)은 faucet 호출 방식이 정해지기 전에는 없다 (Q-29).
 */
@Injectable()
export class WalletService {
  constructor(
    @Inject(ChainReader) protected readonly chain: ChainReader,
    @Inject(ErrandsService) protected readonly errands: ErrandsService,
    @Inject(UsersService) protected readonly users: UsersService,
    @Inject(JobsService) protected readonly jobs: JobsService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async balance(address: Address): Promise<bigint> {
    return this.chain.balance(address);
  }

  /**
   * `GET /wallet`. 잔액을 읽은 김에 잔액 부족으로 막힌 심부름이 풀릴 만큼 찼으면 `wallet.funded`를 낸다
   * (같은 일로 두 번 나가도 errand-actions가 상태로 걸러 한 번만 이어간다).
   */
  async view(userId: string): Promise<WalletView> {
    const address = await this.users.walletOf(userId);
    const balance = await this.chain.balance(address);
    const money = await this.errands.listMoneyEvents(userId, RECENT_LIMIT);
    const now = this.clock.nowMs();
    const recent: WalletTx[] = money.map((m) => {
      const parsed = StoredQuoteSchema.safeParse(m.errand.quote);
      const amount = m.errand.amountAokrw ?? 0n;
      const day = formatDayLabel(m.atMs, now);
      const refunded = m.type === "refunded";
      return {
        // 제목 (Wallet 보드): 예약은 "강남 화로 보증금", 구독 회차는 "아침 커피 구독", 나머지는 견적 제목
        title: parsed.success ? moneyTitle(m.errand.kind, parsed.data) : "심부름",
        at: day === "오늘" || day === "어제" ? day + " " + formatKstTime(m.atMs) : day,
        amount: (refunded ? "+" : "-") + formatWon(amount),
        direction: refunded ? "in" : "out",
        ...(m.txHash === null ? {} : { txHash: m.txHash as `0x${string}` }),
      };
    });
    await this.announceIfFunded(userId, balance);
    return { balance: balance.toString(), balanceText: formatWon(balance), address, addressShort: shortHex(address), recent };
  }

  /**
   * `POST /wallet/faucet`: 마루 faucet 호출 방식과 하루 한도가 아직 확인되지 않았다 (Q-29, wallet.md 열린 질문, 확인 필요: 마루 팀).
   * 서버는 돈을 거치지 않고 faucet이 사용자 주소로 직접 보내게 하는 길만 쓸 수 있다. 그 길이 확인되기 전에는 없는 것으로 거절한다.
   */
  faucet(): never {
    throw new AppError("SERVICE_UNAVAILABLE", "테스트 돈 받기는 아직 열리지 않았다: 마루 faucet 호출 방식을 확인하지 못했다 (Q-29)");
  }

  private async announceIfFunded(userId: string, balance: bigint): Promise<void> {
    const waiting = await this.errands.listBlocked(userId, "CHAIN_INSUFFICIENT_FUNDS");
    if (waiting.some((e) => e.amountAokrw !== null && e.amountAokrw <= balance)) {
      await this.events.emitAsync(EVENTS.walletFunded, { userId, balance } satisfies WalletFundedEvent);
    }
  }
}
