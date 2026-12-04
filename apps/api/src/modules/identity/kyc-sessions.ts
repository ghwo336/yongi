import { Inject, Injectable } from "@nestjs/common";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import type { KycCookie } from "./kyc-client";

/** 사용자의 KYC 로그인을 기억하는 시간. 이 안에 입력하고 승인하면 된다 (KYC 쪽 세션 시간은 미확인). */
export const KYC_SESSION_TTL_MS = 30 * 60_000;

/**
 * 사용자별 KYC 쿠키. 프로세스 메모리에만 둔다: DB에 안 쓰고 로그에 안 낸다. 재시작하면 비고, 그때는 앱이 서명부터 다시 한다.
 */
@Injectable()
export class KycSessions {
  private readonly entries = new Map<string, { cookie: KycCookie; at: number }>();

  constructor(@Inject(CLOCK) private readonly clock: Clock) {}

  set(userId: string, cookie: KycCookie): void {
    this.entries.set(userId, { cookie, at: this.clock.nowMs() });
  }

  get(userId: string): KycCookie | undefined {
    const found = this.entries.get(userId);
    if (found === undefined) return undefined;
    if (this.clock.nowMs() - found.at >= KYC_SESSION_TTL_MS) {
      this.entries.delete(userId);
      return undefined;
    }
    return found.cookie;
  }

  delete(userId: string): void {
    this.entries.delete(userId);
  }
}
