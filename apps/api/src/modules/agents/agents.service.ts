import { Inject, Injectable } from "@nestjs/common";
import { OnEvent } from "@nestjs/event-emitter";
import type { Address, AgentView, SignStep, WakeStepId } from "@yongi/shared";
import { AppError, DEFAULT_PER_TX_LIMIT_AOKRW, formatWon } from "@yongi/shared";
import { encodeAbiParameters, encodeFunctionData } from "viem";
import type { Hex } from "viem";
import { EVENTS } from "../../common/events";
import type { AccountDeletedEvent } from "../../common/events";
import { ERRAND_ROUTER_ABI, IDENTITY_REGISTRY_ABI } from "../chain/abi";
import { ChainReader } from "../chain/chain-reader";
import { PaymentService } from "../payment/payment.service";
import { AgentsRepository } from "./agents.repository";
import type { AgentRow } from "./agents.repository";

const TRANSFER_LIMIT_KEY = "TransferLimit";
/** 같은 단계를 거절, 기한 지남 뒤 다시 누를 때 새 서명 요청을 만드는 시도 상한 (사람이 누를 때마다 한 번). */
const MAX_REQUEST_ROUNDS = 20;

export type WakeCall = { to: Address; value: bigint; data: Hex };
type StepState = "done" | "now" | "todo";

/** 깨우기 단계 글 (Wake 보드의 단계 글. 한 번에 쓸 돈은 기본값). 서버가 쓴다 (앱은 단계를 세지 않는다). */
const STEP_LABELS: Record<WakeStepId, string> = {
  register: "신분증 만들기",
  transferLimit: "한 번에 쓸 돈 정하기 (" + formatWon(DEFAULT_PER_TX_LIMIT_AOKRW) + ")",
  enroll: "심부름 길 열기",
};
const STEP_ORDER: readonly WakeStepId[] = ["register", "transferLimit", "enroll"];

/**
 * 용이 깨우기(8004 등록, 한도 기록, 라우터 묶기)와 전역 한도 호출 준비 (agents.md).
 * 서버는 호출을 만들어 사용자 지갑에 서명을 청하기만 한다. 판정은 체인 값을 읽어서 한다.
 * 서명 요청 하나에 호출 하나 (길 NA): 단계마다 prepare, 서명, complete. 묶음 서명은 스파이크 N3 뒤에 (1b).
 */
@Injectable()
export class AgentsService {
  constructor(
    @Inject(AgentsRepository) private readonly repo: AgentsRepository,
    @Inject(PaymentService) private readonly payment: PaymentService,
    @Inject(ChainReader) private readonly chain: ChainReader,
  ) {}

  /** 처음 로그인 때 auth가 부른다. 같은 사용자에 두 번 불러도 행은 하나. */
  async init(userId: string, walletAddress: Address): Promise<void> {
    await this.repo.insertIfMissing(userId, walletAddress);
  }

  /** 캐시 행으로 만든 표시 값 (`GET /me`의 agent). 체인 읽기는 complete에서. */
  async status(userId: string): Promise<AgentView> {
    return this.view(await this.row(userId));
  }

  /**
   * 서명 지시. `step`이 없으면 지금 할 단계(`now`) 하나, 있으면 그 단계만 (이미 끝난 단계면 거절).
   * 체인에서 현재 값을 다시 읽고 만든다 (register를 두 번 보내 id가 둘 생기지 않게).
   */
  async prepareWake(userId: string, step?: WakeStepId): Promise<SignStep> {
    const row = await this.row(userId);
    const snapshot = await this.snapshot(row);
    const states = this.states(this.stepsDone(snapshot));
    const target = step ?? STEP_ORDER.find((id) => states[id] !== "done");
    if (target === undefined) throw new AppError("VALIDATION", "깨우기가 이미 끝났다", { field: "step" });
    if (states[target] === "done") throw new AppError("VALIDATION", "이미 끝난 단계다", { field: "step" });
    if (step !== undefined && states[target] !== "now") {
      throw new AppError("VALIDATION", "앞 단계부터 해야 한다", { field: "step" });
    }
    const { call, keySuffix } = this.callFor(target, snapshot);
    return this.requestFreshIfStale(userId, target, keySuffix, call, await this.repo.pouchiTarget(userId));
  }

  /** 서명 뒤 판정: 체인 값을 읽어 행을 맞춘다. 앱이 보낸 결과는 보지 않는다 (찾는 길일 뿐). */
  async completeWake(userId: string): Promise<AgentView> {
    const row = await this.row(userId);
    const snapshot = await this.snapshot(row);
    await this.repo.update(userId, {
      agentIds: snapshot.ids.map((id) => id.toString(10)),
      limitSet: this.allLimitsSet(snapshot),
      boundRouter: snapshot.enrolled,
    });
    return this.view({ ...row, agentIds: snapshot.ids.map((id) => id.toString(10)), limitSet: this.allLimitsSet(snapshot), boundRouter: snapshot.enrolled });
  }

  /** 전역 한도(8004 setMetadata TransferLimit)를 모든 agent id에 쓰는 호출들 (perms가 부른다). 모든 id에 써야 CHAIN_LIMIT_UNSET이 안 난다. */
  async buildGlobalLimitCalls(userId: string, perTxLimitAokrw: bigint): Promise<WakeCall[]> {
    const row = await this.row(userId);
    const ids = (await this.snapshot(row)).ids;
    if (ids.length === 0) throw new AppError("CHAIN_NOT_ENROLLED", "용이 신분증이 없다");
    return ids.map((id) => this.setLimitCall(id, perTxLimitAokrw));
  }

  @OnEvent(EVENTS.accountDeleted)
  async onAccountDeleted(event: AccountDeletedEvent): Promise<void> {
    // 체인의 8004 등록은 남는다. 캐시 행만 지운다.
    await this.repo.remove(event.userId);
  }

  private async row(userId: string): Promise<AgentRow> {
    const row = await this.repo.find(userId);
    if (row === undefined) throw new AppError("NOT_FOUND", "용이가 없다");
    return row;
  }

  /**
   * 이 사용자의 지금 8004 agent id. agents 행의 agentIds를 힌트로 쓰되 체인(ownerOf, balanceOf)으로 다시 확인한다.
   * 체인에서 찾은 값이 행과 다르면 행의 agentIds를 맞춘다 (다음 읽기의 시드). 이 모듈의 유일한 읽기 중 쓰기이고, 쓰는 칸은 agentIds뿐이다.
   * 행이 없으면 NOT_FOUND. perms(전역 한도)와 errand-actions(liveExtras, payment.perTxLimit에 힌트로 넘긴다)가 agentIds를 읽을 때 이 함수를 쓴다. payment는 agents를 못 부르니 직접 읽을 때는 힌트 없이 chain을 부른다.
   */
  async agentIdsOf(userId: string): Promise<bigint[]> {
    return this.syncedIds(await this.row(userId));
  }

  private async syncedIds(row: AgentRow): Promise<bigint[]> {
    const ids = await this.chain.identity.agentIds(row.walletAddress as Address, row.agentIds.map((id) => BigInt(id)));
    const text = ids.map((id) => id.toString(10));
    if (text.length !== row.agentIds.length || text.some((id, i) => id !== row.agentIds[i])) await this.repo.update(row.userId, { agentIds: text });
    return ids;
  }

  private async snapshot(row: AgentRow): Promise<{ ids: bigint[]; limits: Array<bigint | null>; enrolled: boolean }> {
    const wallet = row.walletAddress as Address;
    const ids = await this.syncedIds(row);
    const limits: Array<bigint | null> = [];
    for (const id of ids) limits.push(await this.chain.identity.transferLimit(id));
    const enrolled = ids.length === 0 ? false : await this.chain.router.enrolled(wallet);
    return { ids, limits, enrolled };
  }

  private allLimitsSet(s: { ids: bigint[]; limits: Array<bigint | null> }): boolean {
    return s.ids.length > 0 && s.limits.every((l) => l !== null);
  }

  private states(done: Record<WakeStepId, boolean>): Record<WakeStepId, StepState> {
    let seenNow = false;
    const out = {} as Record<WakeStepId, StepState>;
    for (const id of STEP_ORDER) {
      if (done[id]) out[id] = "done";
      else if (!seenNow) {
        out[id] = "now";
        seenNow = true;
      } else out[id] = "todo";
    }
    return out;
  }

  private stepsDone(s: { ids: bigint[]; limits: Array<bigint | null>; enrolled: boolean }): Record<WakeStepId, boolean> {
    return { register: s.ids.length > 0, transferLimit: this.allLimitsSet(s), enroll: s.enrolled };
  }

  private view(row: AgentRow): AgentView {
    const states = this.states({ register: row.agentIds.length > 0, transferLimit: row.limitSet, enroll: row.boundRouter });
    const awake = STEP_ORDER.every((id) => states[id] === "done");
    return { awake, wakeSteps: STEP_ORDER.map((id) => ({ id, label: STEP_LABELS[id], state: states[id] })) };
  }

  private callFor(step: WakeStepId, s: { ids: bigint[]; limits: Array<bigint | null> }): { call: WakeCall; keySuffix: string } {
    if (step === "register") {
      return {
        call: { to: this.chain.identityRegistryAddress(), value: 0n, data: encodeFunctionData({ abi: IDENTITY_REGISTRY_ABI, functionName: "register" }) },
        keySuffix: "",
      };
    }
    if (step === "transferLimit") {
      const index = s.limits.findIndex((l) => l === null);
      const id = s.ids[index];
      if (id === undefined) throw new AppError("INTERNAL", "한도를 정할 agent id가 없다");
      return { call: this.setLimitCall(id, DEFAULT_PER_TX_LIMIT_AOKRW), keySuffix: ":" + id.toString(10) };
    }
    return {
      call: { to: this.chain.routerAddress(), value: 0n, data: encodeFunctionData({ abi: ERRAND_ROUTER_ABI, functionName: "enroll" }) },
      keySuffix: "",
    };
  }

  private setLimitCall(agentId: bigint, limitAokrw: bigint): WakeCall {
    return {
      to: this.chain.identityRegistryAddress(),
      value: 0n,
      data: encodeFunctionData({
        abi: IDENTITY_REGISTRY_ABI,
        functionName: "setMetadata",
        args: [agentId, TRANSFER_LIMIT_KEY, encodeAbiParameters([{ type: "uint256" }], [limitAokrw])],
      }),
    };
  }

  /** 같은 단계의 서명 요청은 하나(멱등 키). 앞 요청이 거절, 기한 지남이면 사람이 다시 누른 것이므로 새 키로 만든다. */
  private async requestFreshIfStale(userId: string, step: WakeStepId, keySuffix: string, call: WakeCall, target?: { walletId: string; appId?: string }): Promise<SignStep> {
    const summary = [
      { label: "무엇", value: STEP_LABELS[step] },
      ...(step === "transferLimit" ? [{ label: "한 번에 쓸 돈", value: formatWon(DEFAULT_PER_TX_LIMIT_AOKRW), tone: "strong" as const, divider: true }] : []),
    ];
    for (let round = 0; round < MAX_REQUEST_ROUNDS; round += 1) {
      const key = "wake:" + userId + ":" + step + keySuffix + (round === 0 ? "" : ":r" + round);
      const stepResult = await this.payment.buildSign(call, { idempotencyKey: key, title: STEP_LABELS[step], summary, ...(target === undefined ? {} : target) });
      if (stepResult.sign.mode !== "request") return stepResult;
      const status = await this.payment.signingStatus(stepResult.sign.requestId);
      if (status !== "rejected" && status !== "expired") return stepResult;
    }
    throw new AppError("POUCHI_BUSY", "서명 요청을 새로 만들 수 없다");
  }
}
