import { Inject, Injectable } from "@nestjs/common";
import type { Address } from "@yongi/shared";
import { AppError, POUCHI_MOCK_LOGIN_PREFIX, POUCHI_MOCK_RESULT_PREFIX } from "@yongi/shared";
import { keccak256, toBytes } from "viem";
import type { Hex } from "viem";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { uuidv7 } from "../../common/ids";
import type { PouchiPort, SigningStatus } from "./pouchi.port";

const SIGN_REQUEST_TTL_MS = 10 * 60 * 1000;
export const MOCK_LOGIN_PREFIX = POUCHI_MOCK_LOGIN_PREFIX;
export const MOCK_RESULT_PREFIX = POUCHI_MOCK_RESULT_PREFIX;

type StoredRequest = {
  requestId: string;
  idempotencyKey: string;
  to: Address;
  value: bigint;
  data: Hex;
  title: string;
  expiresAtMs: number;
  status: SigningStatus;
  txHash?: Hex;
};

/**
 * 목 구현 (테스트와 단계 1a). 실제 SDK도 네트워크도 키도 없다.
 * 로그인 결과는 `mock-login:<이름>` 꼴만 받아들이고, 지갑 주소는 이름의 해시에서 정한다 (키가 아니다).
 * 서명 요청은 `approve`, `reject`로 시험이 결과를 정한다 (운영 코드는 이 메서드를 부르지 않는다).
 */
@Injectable()
export class MockPouchiAdapter implements PouchiPort {
  private readonly requests = new Map<string, StoredRequest>();
  private readonly byKey = new Map<string, string>();

  constructor(@Inject(CLOCK) private readonly clock: Clock) {}

  async verifyLogin(input: { kind: "session_handle" | "access_token"; value: string }): Promise<{ walletId: string; walletAddress: Address; tenantId: string }> {
    if (!input.value.startsWith(MOCK_LOGIN_PREFIX) || input.value.length === MOCK_LOGIN_PREFIX.length) {
      throw new AppError("AUTH_REQUIRED", "파우치 로그인 결과를 확인할 수 없다");
    }
    const seed = input.value.slice(MOCK_LOGIN_PREFIX.length);
    return {
      walletId: "mock-wallet-" + seed,
      walletAddress: ("0x" + keccak256(toBytes("mock-wallet:" + seed)).slice(26)) as Address,
      tenantId: "mock-tenant",
    };
  }

  async createSignRequest(input: { to: Address; value: bigint; data: Hex; idempotencyKey: string; title: string }): Promise<{ requestId: string; expiresAtMs: number }> {
    const existing = this.byKey.get(input.idempotencyKey);
    const found = existing === undefined ? undefined : this.requests.get(existing);
    if (found !== undefined) return { requestId: found.requestId, expiresAtMs: found.expiresAtMs };
    const requestId = "mock-req-" + uuidv7();
    const stored: StoredRequest = {
      requestId,
      idempotencyKey: input.idempotencyKey,
      to: input.to,
      value: input.value,
      data: input.data,
      title: input.title,
      expiresAtMs: this.clock.nowMs() + SIGN_REQUEST_TTL_MS,
      status: "pending",
    };
    this.requests.set(requestId, stored);
    this.byKey.set(input.idempotencyKey, requestId);
    return { requestId, expiresAtMs: stored.expiresAtMs };
  }

  async getSigningRequest(requestId: string): Promise<{ status: SigningStatus; txHash?: Hex; idempotencyKey?: string }> {
    const r = this.mustFind(requestId);
    return this.view(r);
  }

  async completeBridgeResult(resultHandle: string): Promise<{ requestId: string; status: SigningStatus; txHash?: Hex; idempotencyKey?: string }> {
    if (!resultHandle.startsWith(MOCK_RESULT_PREFIX)) throw new AppError("POUCHI_SUBMISSION_FAILED", "알 수 없는 결과 핸들");
    const r = this.mustFind(resultHandle.slice(MOCK_RESULT_PREFIX.length));
    return { requestId: r.requestId, ...this.view(r) };
  }

  // ---- 시험 조작 (운영 코드는 부르지 않는다)
  approve(requestId: string, txHash: Hex): void {
    const r = this.mustFind(requestId);
    r.status = "approved";
    r.txHash = txHash;
  }

  reject(requestId: string): void {
    this.mustFind(requestId).status = "rejected";
  }

  /** 만들어진 요청 (멱등 시험용). */
  list(): StoredRequest[] {
    return [...this.requests.values()];
  }

  resultHandleFor(requestId: string): string {
    return MOCK_RESULT_PREFIX + requestId;
  }

  private view(r: StoredRequest): { status: SigningStatus; txHash?: Hex; idempotencyKey?: string } {
    const status: SigningStatus = r.status === "pending" && this.clock.nowMs() > r.expiresAtMs ? "expired" : r.status;
    return r.txHash === undefined || status !== "approved" ? { status, idempotencyKey: r.idempotencyKey } : { status, txHash: r.txHash, idempotencyKey: r.idempotencyKey };
  }

  private mustFind(requestId: string): StoredRequest {
    const r = this.requests.get(requestId);
    if (r === undefined) throw new AppError("POUCHI_SUBMISSION_FAILED", "알 수 없는 서명 요청");
    return r;
  }
}
