import { Inject, Injectable } from "@nestjs/common";
import { EventEmitter2, OnEvent } from "@nestjs/event-emitter";
import type { Address, PermsPrepareResult, PermsView, ServiceId, ServicePerm, SignStep } from "@yongi/shared";
import { AppError, DEFAULT_PER_TX_LIMIT_AOKRW, DEFAULT_SERVICE_PERIOD_LIMIT_AOKRW, DEFAULT_SERVICE_WINDOW_SEC, formatKstDate, formatWon, onchainServiceId } from "@yongi/shared";
import { encodeFunctionData, encodePacked, keccak256 } from "viem";
import { CLOCK } from "../../common/clock";
import type { Clock } from "../../common/clock";
import { EVENTS } from "../../common/events";
import type { ChainLimitChangedEvent, ChainPausedChangedEvent, PermsChangedEvent } from "../../common/events";
import { uuidv7 } from "../../common/ids";
import { AgentsService } from "../agents/agents.service";
import { ERRAND_ROUTER_ABI } from "../chain/abi";
import { ChainReader } from "../chain/chain-reader";
import type { RouterServiceStatus } from "../chain/chain-reader";
import { CallsService } from "../calls/calls.service";
import { PaymentService } from "../payment/payment.service";
import { SubscriptionsService } from "../subscriptions/subscriptions.service";
import { UsersService } from "../users/users.service";
import { isConfigured, isEnded, PERM_SERVICES, toServicePerm, UNTIL_ENDLESS } from "./perm-view";

const UINT128_MAX = 2n ** 128n - 1n;

export type PrepareBody = { enabled?: boolean; perTxCap?: string; periodLimit?: string; windowSec?: number; expiresAtMs?: number };

/**
 * 서비스 한도, 전역 한 번에 한도, 멈춤: 읽기와 서명 지시 만들기 (perms.md). 서버는 사용자 한도를 쓰지 못한다:
 * 바꾸는 호출은 사용자 지갑이 서명할 지시(SignStep)로만 만든다. 응답 숫자는 항상 체인 값이다 (캐시 없음).
 * 올리든 내리든 서명 한 번. "바로 된다"고 말하지 않는다: complete가 체인을 다시 읽어 준 값이 기준이다.
 */
@Injectable()
export class PermsService {
  constructor(
    @Inject(PaymentService) protected readonly payment: PaymentService,
    @Inject(ChainReader) protected readonly chain: ChainReader,
    @Inject(UsersService) protected readonly users: UsersService,
    @Inject(CallsService) protected readonly calls: CallsService,
    @Inject(AgentsService) protected readonly agents: AgentsService,
    @Inject(SubscriptionsService) protected readonly subscriptions: SubscriptionsService,
    @Inject(EventEmitter2) private readonly events: EventEmitter2,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  /** `GET /perms`: 체인의 한 번에 한도, 서비스별 한도와 창 사용량, 끝난 서비스, 멈춤 두 겹. */
  async read(userId: string): Promise<PermsView> {
    const wallet = await this.users.walletOf(userId);
    const [globalPerTx, paused] = await Promise.all([this.globalPerTx(userId), this.pausedView(userId, wallet)]);
    const now = this.clock.nowMs();
    const services: ServicePerm[] = [];
    const ended: ServicePerm[] = [];
    for (const service of PERM_SERVICES) {
      const status = await this.chain.router.serviceStatus(wallet, service.id);
      if (!isConfigured(status)) continue;
      const subscription = service.id === "subscription-mock" ? await this.activeSubscription(userId, service.id) : undefined;
      const perm = toServicePerm(service, status, globalPerTx, { paused: paused.chain || paused.server, nowMs: now, ...(subscription === undefined ? {} : { subscription }) });
      (isEnded(status, now) ? ended : services).push(perm);
    }
    return { global: { perTxLimit: globalPerTx.toString() }, services, ended, paused };
  }

  /** `GET /perms/:serviceId`: 아직 안 켠 서비스면 서버 기본 한도로 채운 값 (Grant 시트). */
  async get(userId: string, serviceId: ServiceId): Promise<ServicePerm> {
    const wallet = await this.users.walletOf(userId);
    const [globalPerTx, paused, status] = await Promise.all([this.globalPerTx(userId), this.pausedView(userId, wallet), this.chain.router.serviceStatus(wallet, serviceId)]);
    const now = this.clock.nowMs();
    return toServicePerm(this.service(serviceId), isConfigured(status) ? status : this.defaults(serviceId, status, now, globalPerTx), globalPerTx, { paused: paused.chain || paused.server, nowMs: now });
  }

  /**
   * `POST /perms/:serviceId/prepare`: 받은 칸과 체인 현재 값으로 `setServiceLimit` 전체 인자를 채워 서명 지시를 만든다.
   * 한도를 안 정한 서비스를 값 없이 켜려고 하면 `grant` (판단은 서버). 서비스 한 번에 한도가 전역 한도보다 크면 거절한다.
   */
  async prepare(userId: string, serviceId: ServiceId, body: PrepareBody, idempotencyKey?: string): Promise<PermsPrepareResult> {
    const wallet = await this.users.walletOf(userId);
    const current = await this.chain.router.serviceStatus(wallet, serviceId);
    const hasValues = body.perTxCap !== undefined || body.periodLimit !== undefined || body.windowSec !== undefined || body.expiresAtMs !== undefined;
    if (body.enabled === true && !isConfigured(current) && !hasValues) return { next: "grant" };
    const now = this.clock.nowMs();
    const globalPerTx = await this.globalPerTx(userId);
    const base = isConfigured(current) ? current : this.defaults(serviceId, current, now, globalPerTx);
    const next = {
      enabled: body.enabled ?? (isConfigured(current) ? current.enabled : true),
      perTxCap: body.perTxCap === undefined ? base.perTxCap : BigInt(body.perTxCap),
      periodLimit: body.periodLimit === undefined ? base.periodLimit : BigInt(body.periodLimit),
      windowSec: body.windowSec ?? base.windowSec,
      expiresAtMs: body.expiresAtMs ?? base.expiresAtMs,
    };
    if (next.perTxCap > UINT128_MAX) throw new AppError("VALIDATION", "한 번에 쓸 돈이 너무 크다", { field: "perTxCap" });
    if (next.periodLimit > UINT128_MAX) throw new AppError("VALIDATION", "합쳐서 쓸 돈이 너무 크다", { field: "periodLimit" });
    if (globalPerTx > 0n && next.perTxCap > globalPerTx) throw new AppError("VALIDATION", "서비스 한 번에 쓸 돈은 전체 한 번에 쓸 돈 " + formatWon(globalPerTx) + "을 넘을 수 없다", { field: "perTxCap" });
    if (next.periodLimit > 0n && next.windowSec <= 0) throw new AppError("VALIDATION", "합쳐서 세는 기간이 필요하다", { field: "windowSec" });
    if (next.periodLimit === 0n && next.enabled) throw new AppError("VALIDATION", "합쳐서 쓸 돈을 정해 주세요", { field: "periodLimit" });
    if (next.expiresAtMs > 0 && next.expiresAtMs <= now) throw new AppError("VALIDATION", "끝나는 날이 지났다", { field: "expiresAtMs" });
    const service = this.service(serviceId);
    this.beforePrepare.set(userId + ":" + serviceId, fingerprint(toServicePerm(service, isConfigured(current) ? current : this.defaults(serviceId, current, now, globalPerTx), globalPerTx, { paused: false, nowMs: now })));
    const step = await this.sign(
      userId,
      {
        to: this.chain.routerAddress(),
        value: 0n,
        data: encodeFunctionData({
          abi: ERRAND_ROUTER_ABI,
          functionName: "setServiceLimit",
          args: [onchainServiceId(serviceId), next.enabled, next.perTxCap, next.periodLimit, BigInt(next.windowSec), BigInt(Math.floor(next.expiresAtMs / 1000))],
        }),
      },
      // 서명 창 제목은 "{서비스}에 쓸 돈 정하기", 줄 이름은 PermEdit 보드의 칸 이름 (DR-39). 끝나는 날이 없으면 "계속"
      service.name + "에 쓸 돈 정하기",
      [
        { label: "한 번에 쓸 돈", value: formatWon(next.perTxCap) + "까지" },
        // 세는 기간도 서명 창에 보이게 값 앞에 붙인다 (시안 Grant "7일에 150,000원까지" 꼴, Opus 검토). 날 단위가 아니면 줄 글은 그대로
        { label: "합쳐서 쓸 돈", value: (next.windowSec > 0 && next.windowSec % 86400 === 0 ? next.windowSec / 86400 + "일에 " : "") + formatWon(next.periodLimit) + "까지" },
        { label: "끝나는 날", value: next.expiresAtMs > 0 ? formatKstDate(next.expiresAtMs) + "까지" : UNTIL_ENDLESS },
      ],
      idempotencyKey,
    );
    return { next: "sign", step };
  }

  /** `POST /perms/:serviceId/complete`: 체인 값을 다시 읽어 준다 (앱이 보낸 값은 쓰지 않는다). 켜졌으면 기다리던 심부름이 새 확인 카드를 받는다. */
  async complete(userId: string, serviceId: ServiceId): Promise<{ perm: ServicePerm }> {
    const perm = await this.get(userId, serviceId);
    // 체인 값이 서명 전과 달라졌을 때만 알린다 (서명을 취소했거나 거래가 아직 안 들어갔으면 알리지 않는다: 그때는 새 확인 카드를 낼 이유가 없다).
    // 서명 전 값을 모르면(서버가 다시 떴다) 알린다: 받는 쪽이 살아 있는 카드가 있으면 건너뛴다. 체인에서 늦게 바뀌면 인덱서가 알려 준다 (onChainLimitChanged).
    const key = userId + ":" + serviceId;
    const before = this.beforePrepare.get(key);
    const after = fingerprint(perm);
    if (before === undefined || before !== after) {
      this.beforePrepare.delete(key);
      this.events.emit(EVENTS.permsChanged, { userId, serviceId } satisfies PermsChangedEvent);
    }
    return { perm };
  }

  /** 인덱서가 읽은 서비스 한도 바뀜(`ServiceLimitSet`): 그 사용자의 기다리던 심부름이 새 확인 카드를 받게 알린다. 우리 사용자나 목록의 서비스가 아니면 건너뛴다. */
  @OnEvent(EVENTS.chainLimitChanged)
  async onChainLimitChanged(event: ChainLimitChangedEvent): Promise<void> {
    const userId = await this.users.userIdOfWallet(event.wallet);
    const service = PERM_SERVICES.find((s) => onchainServiceId(s.id).toLowerCase() === event.serviceId.toLowerCase());
    if (userId === null || service === undefined) return;
    this.events.emit(EVENTS.permsChanged, { userId, serviceId: service.id } satisfies PermsChangedEvent);
  }

  /** 인덱서가 읽은 체인 멈춤 바뀜: 멈춤이 풀렸으면(`paused: false`) 멈춤으로 막힌 심부름이 새 확인 카드를 받는다. */
  @OnEvent(EVENTS.chainPausedChanged)
  async onChainPausedChanged(event: ChainPausedChangedEvent): Promise<void> {
    const userId = await this.users.userIdOfWallet(event.wallet);
    if (userId === null || event.paused) return;
    this.events.emit(EVENTS.permsChanged, { userId, paused: false } satisfies PermsChangedEvent);
  }

  /** 서명 지시를 만들 때의 체인 값 (complete가 바뀌었는지 보려고). 이 프로세스 메모리라 재시작하면 빈다. */
  private readonly beforePrepare = new Map<string, string>();

  /** `POST /perms/global/prepare`: 모든 agent id의 `TransferLimit`. 호출이 여럿이면 서명 묶음이 필요해 1b(N3) 전에는 거절한다. */
  async globalPrepare(userId: string, perTxLimitAokrw: bigint, idempotencyKey?: string): Promise<SignStep> {
    const calls = await this.agents.buildGlobalLimitCalls(userId, perTxLimitAokrw);
    const [call] = calls;
    if (call === undefined || calls.length > 1) throw new AppError("SERVICE_UNAVAILABLE", "용이 신분증이 둘 이상이면 서명을 한 번에 묶어야 한다 (스파이크 N3)");
    return this.sign(userId, call, "한 번에 쓸 돈 정하기 (" + formatWon(perTxLimitAokrw) + ")", [{ label: "한 번에", value: formatWon(perTxLimitAokrw) + "까지", tone: "strong" }], idempotencyKey);
  }

  async globalComplete(userId: string): Promise<{ global: PermsView["global"] }> {
    return { global: { perTxLimit: (await this.globalPerTx(userId)).toString() } };
  }

  /**
   * `POST /perms/pause/prepare`: 멈춤은 서버 멈춤을 먼저 즉시 켠 뒤 체인 멈춤 서명을 청한다 (서명을 취소해도 서버 멈춤은 남는다).
   * 깨우기는 서명만 청하고 서버 멈춤은 complete가 체인에서 풀림을 본 뒤에 푼다. 진행 중 통화 끊기는 calls 모듈이 생기면 여기서 부른다 (지금은 없다).
   */
  async pausePrepare(userId: string, paused: boolean, idempotencyKey?: string): Promise<SignStep> {
    await this.applyPauseState(userId, paused);
    return this.pauseSign(userId, paused, idempotencyKey);
  }

  /**
   * 멈춤, 깨우기가 서버 쪽에 남기는 상태 (서버 멈춤 켜기, 통화 끊기, 깨우기 의도). 멱등이라 같은 일을 다시 해도 같다.
   * 같은 키 다시 묻기의 첫 결과 기억(`IdempotencyStore`)에 가두지 않는다: 그 사이 상태가 바뀌었어도(깨운 뒤 다시 멈춤) 멈춤은 늘 켜져야 한다.
   */
  async applyPauseState(userId: string, paused: boolean): Promise<void> {
    if (paused) {
      this.pendingWake.delete(userId);
      await this.users.setServerPaused(userId, true);
      // 진행 중 통화는 멈춤과 함께 끊는다 (stop-and-refund.md). 못 끊어도 멈춤은 그대로 간다 (calls가 실패를 적는다)
      await this.calls.hangupAll(userId);
    } else {
      this.pendingWake.add(userId);
    }
  }

  /** 멈춤, 깨우기의 체인 서명 지시 (이 부분만 같은 키로 첫 결과를 돌려줄 수 있다). */
  async pauseSign(userId: string, paused: boolean, idempotencyKey?: string): Promise<SignStep> {
    return this.sign(
      userId,
      { to: this.chain.routerAddress(), value: 0n, data: encodeFunctionData({ abi: ERRAND_ROUTER_ABI, functionName: "setPaused", args: [paused] }) },
      paused ? "모두 멈추기" : "다시 깨우기",
      [],
      idempotencyKey,
    );
  }

  /**
   * 계정 지우기의 체인 멈춤 서명 (account가 부른다): `setPaused(true)` 서명만 청한다. 서버 멈춤은 켜지 않는다 (서명을 취소하면 아무것도 바뀌지 않는다, account.md).
   */
  async buildPauseSign(userId: string, idempotencyKey?: string): Promise<SignStep> {
    return this.sign(
      userId,
      { to: this.chain.routerAddress(), value: 0n, data: encodeFunctionData({ abi: ERRAND_ROUTER_ABI, functionName: "setPaused", args: [true] }) },
      "모두 멈추기",
      [],
      idempotencyKey,
    );
  }

  /** 계정 지우기의 멈춤 판정: 체인이 이 지갑을 멈춘 것으로 읽을 때만 통과한다. 아직 안 보이면 POUCHI_TIMEOUT (아무것도 지우지 않는다). 앱이 준 결과는 찾는 길일 뿐이다. */
  async judgePause(userId: string): Promise<void> {
    const wallet = await this.users.walletOf(userId);
    if (!(await this.chain.router.paused(wallet))) throw new AppError("POUCHI_TIMEOUT", "체인 멈춤이 아직 확인되지 않는다");
  }

  /** 체인 멈춤을 읽어 맞춘다: 깨우기가 체인에서 확인되면 서버 멈춤도 푼다. 체인에 아직 안 보이면 서버 멈춤은 그대로 둔다 (실제로 걸린 겹만 말한다). */
  async pauseComplete(userId: string): Promise<{ paused: PermsView["paused"] }> {
    const wallet = await this.users.walletOf(userId);
    const chain = await this.chain.router.paused(wallet);
    const server = await this.users.isServerPaused(userId);
    if (!chain && server && this.pendingWake.delete(userId)) await this.users.setServerPaused(userId, false);
    return { paused: await this.pausedView(userId, wallet) };
  }

  /** `POST /perms/pause/cancel`: 서버만 걸린 멈춤을 서명 없이 푼다. 체인 멈춤이 걸려 있으면 거절. */
  async pauseCancel(userId: string): Promise<{ paused: PermsView["paused"] }> {
    const wallet = await this.users.walletOf(userId);
    if (await this.chain.router.paused(wallet)) throw new AppError("VALIDATION", "체인 멈춤이 걸려 있어 서명 없이 풀 수 없다");
    await this.users.setServerPaused(userId, false);
    return { paused: await this.pausedView(userId, wallet) };
  }

  /**
   * 깨우기 서명을 청한 사용자 (complete가 서버 멈춤을 풀어도 되는 사람). 이 프로세스 메모리라 재시작하면 비고, 그러면 서버 멈춤은 풀리지 않는다
   * (안전한 쪽). complete는 방향을 모른다: `SignResult`에 방향이 없어서다.
   */
  private readonly pendingWake = new Set<string>();

  // ---------------------------------------------------------------- 도우미

  /** 전역 한 번에 쓸 돈: 모든 agent id의 TransferLimit 중 가장 낮은 값 (낮은 값이 적용된다, wallet-and-limits.md). 없으면 0. */
  private async globalPerTx(userId: string): Promise<bigint> {
    const ids = await this.agents.agentIdsOf(userId);
    let lowest: bigint | null = null;
    for (const id of ids) {
      const limit = await this.chain.identity.transferLimit(id);
      if (limit !== null && (lowest === null || limit < lowest)) lowest = limit;
    }
    return lowest ?? 0n;
  }

  /** 내 권한 줄에 쓰는 켜진 구독 (이름 "커피", 다음 결제 시각). 가장 가까운 다음 결제 하나. 없으면 undefined. */
  private async activeSubscription(userId: string, serviceId: string): Promise<{ label: string; nextAtMs: number | null } | undefined> {
    const active = (await this.subscriptions.list(userId)).filter((v) => v.serviceId === serviceId && v.status === "active" && v.nextAtMs !== null);
    const next = active.sort((a, b) => (a.nextAtMs ?? 0) - (b.nextAtMs ?? 0))[0];
    return next === undefined ? undefined : { label: next.label, nextAtMs: next.nextAtMs };
  }

  private async pausedView(userId: string, wallet: Address): Promise<PermsView["paused"]> {
    return { chain: await this.chain.router.paused(wallet), server: await this.users.isServerPaused(userId) };
  }

  private service(serviceId: ServiceId): (typeof PERM_SERVICES)[number] {
    const found = PERM_SERVICES.find((s) => s.id === serviceId);
    if (found === undefined) throw new AppError("NOT_FOUND", "한도를 정하는 서비스가 아니다: " + serviceId);
    return found;
  }

  /** 아직 안 켠 서비스의 서버 기본 한도 (wallet-and-limits.md 기본값, Claude 제안). 구독은 기본 기간 한도가 없어 0이다. */
  /** 기본 한도. 한 번에 쓸 돈은 전역 한 번에 한도(0보다 크면)를 넘지 않게 낮춘다: Grant 시트에 보인 값, 앱이 보내는 값, 서버가 받는 값이 같아야 한다 (2026-12-07 Opus 검토). */
  private defaults(serviceId: ServiceId, status: RouterServiceStatus, nowMs: number, globalPerTx: bigint): RouterServiceStatus {
    const periodLimit = (DEFAULT_SERVICE_PERIOD_LIMIT_AOKRW as Readonly<Record<string, bigint>>)[serviceId] ?? 0n;
    return {
      ...status,
      enabled: false,
      perTxCap: globalPerTx > 0n && globalPerTx < DEFAULT_PER_TX_LIMIT_AOKRW ? globalPerTx : DEFAULT_PER_TX_LIMIT_AOKRW,
      periodLimit,
      windowSec: DEFAULT_SERVICE_WINDOW_SEC,
      expiresAtMs: nowMs + DEFAULT_SERVICE_WINDOW_SEC * 1000,
      used: 0n,
      resetAtMs: 0,
    };
  }

  /**
   * 서명 지시. 앱이 `Idempotency-Key`를 실어 왔으면 서명 요청의 멱등 키를 (사용자, 앱 키, 호출 내용)으로 정한다: 같은 일을 같은 키로 다시 물으면 파우치가 같은 서명 요청을 준다 (새 요청이 아니다).
   * 키가 없으면 예전처럼 매번 새 요청이다. 호출 내용을 키에 넣어 같은 키로 다른 내용이 와도 옛 내용의 요청을 돌려주지 않는다.
   */
  private async sign(userId: string, call: { to: Address; value: bigint; data: `0x${string}` }, title: string, summary: SignStep["summary"], idempotencyKey?: string): Promise<SignStep> {
    const appId = await this.users.pouchiAppIdOf(userId);
    const requestKey = idempotencyKey === undefined ? "perms:" + uuidv7() : "perms:" + userId + ":" + idempotencyKey + ":" + keccak256(encodePacked(["address", "uint256", "bytes"], [call.to, call.value, call.data])).slice(2, 18);
    return this.payment.buildSign(call, { idempotencyKey: requestKey, title, summary, walletId: await this.users.pouchiWalletIdOf(userId), ...(appId === undefined ? {} : { appId }) });
  }
}

/** 체인 값이 서명 전후로 달라졌는지 보는 지문 (화면 글은 빼고 값만). */
function fingerprint(perm: ServicePerm): string {
  return [perm.enabled, perm.perTxCap, perm.periodLimit, perm.windowSec, perm.expiresAtMs].join("|");
}
