import { Inject, Injectable, Logger } from "@nestjs/common";
import type { Address, AppErrorCode, FactLine, Receipt, ServiceId, SignStep } from "@yongi/shared";
import { AppError, explorer, formatKstDateTime, formatWon, onchainServiceId } from "@yongi/shared";
import { encodeFunctionData, keccak256, parseAbi, parseEventLogs, toBytes } from "viem";
import type { Hex } from "viem";
import { ChainReader, MAX_LOG_BLOCK_RANGE } from "../chain/chain-reader";
import { decodeChainError } from "../chain/decode-chain-error";
import { ERRAND_ROUTER_ABI } from "../chain/abi";
import { POUCHI_PORT } from "../pouchi/pouchi.port";
import type { PouchiPort } from "../pouchi/pouchi.port";
import { shortHex } from "../../common/short-hex";

/** 결제 한 건의 값 (카드에 보인 값). `quoteHash`는 연결이 만든 값 그대로 쓴다 (payment.md). */
export type PayInput = {
  wallet: Address;
  errandRef: Hex;
  serviceId: ServiceId | string;
  amountAokrw: bigint;
  quoteHash: Hex;
};

/**
 * 막힌 이유는 코드와 읽은 값만 준다. 화면 글(사실 줄)은 cards가 만든다 (cards.md).
 * `balanceAokrw`: 잔액 부족일 때 지갑 잔액. `chainArgs`: 컨트랙트 오류 인자 이름 -> 값 (한도, 넘은 금액 등).
 */
export type BlockedContextValues = { periodLimitAokrw?: bigint; usedAokrw?: bigint; perTxLimitAokrw?: bigint; balanceAokrw?: bigint };

export type PreflightResult =
  | { ok: true }
  | {
      ok: false;
      code: AppErrorCode;
      serviceId?: Hex;
      /** 서비스 기간 한도가 0 = 처음 쓰는 서비스 (한도를 안 정함). confirm이 막힘 카드 대신 `next: 'grant'`를 준다 (errand-router.md "0 값"). */
      needsGrant?: boolean;
      balanceAokrw?: bigint;
      chainArgs?: Readonly<Record<string, unknown>>;
      /** cards.blocked에 그대로 넘기는 읽은 값. 서비스 기간 한도의 "지금까지 씀"은 오류 인자(wouldBeUsed)에서 계산하지 않고 serviceStatus.used를 읽는다. */
      blockedContext: BlockedContextValues;
    };

export type SignStepInput = PayInput & {
  /** 서명 창 제목. */
  title: string;
  /** 요약 판: 받는 곳(서비스 표시 이름)과 무엇. 금액은 이 모듈이 서버 값으로 쓴다. */
  payeeLabel: string;
  what: string;
  /** 서명 요청을 받을 사용자의 파우치 지갑 id (`pouchi_accounts.walletId`). */
  walletId?: string;
  /** 로그인한 앱의 파우치 앱 ID (`pouchi_accounts.appId`). */
  appId?: string;
};

export type JudgeInput = PayInput & {
  /** 길 NA: 서명 요청 id. 서버가 요청 상태를 본다. */
  requestId?: string;
  /** 이 심부름에 만든 서명 요청 id 모두. 앞선 요청의 뒤늦은 승인(현재 요청이 아닌 것)도 멱등 키가 이 심부름 것이면 증거로 본다. */
  requestIds?: readonly string[];
  /** 앱이 준 브리지 결과 핸들. 찾는 길일 뿐 증거가 아니다. */
  resultHandle?: string;
  /** 앱이 준 해시. 찾는 길일 뿐 증거가 아니다 (판정에 쓰지 않는다). */
  txHash?: string;
};

export type LogFact = { txHash: Hex; logIndex: number; blockNumber: bigint };

/** 판정의 세 결과: 성공, 실패, 모름("확인하는 중"). 실패에는 코드가 붙는다. */
export type Judgement =
  | ({ outcome: "confirmed"; paidAtMs: number; payee: Address; checked: { permission: true } } & LogFact)
  | { outcome: "failed"; code: AppErrorCode; reason: string }
  /** 서명은 됐는데 지갑의 userOp이 되돌려졌다 (돈은 안 나갔다). 이동표: 서명 뒤 체인 되돌림은 `blocked`. */
  | { outcome: "reverted"; code: AppErrorCode; serviceId?: Hex; chainArgs: Readonly<Record<string, unknown>>; blockedContext: BlockedContextValues; txHash: Hex }
  | { outcome: "unknown" };

export type RefundJudgement =
  | ({ outcome: "confirmed"; atMs: number; amountAokrw: bigint; checked: { fromPayee: true; toWallet: true; sameErrand: true } } & LogFact)
  | { outcome: "unknown" };

/** 영수증 확인 줄: 서버가 실제로 확인한 것만 (보드 글 그대로, receipt.md, refund-receipt.md). */
export type ReceiptProof =
  | { kind: "permission"; serviceLabel: string }
  | { kind: "perTxLimit"; limitAokrw: bigint }
  | { kind: "refundFrom"; serviceLabel: string }
  | { kind: "refundTo" }
  | { kind: "sameErrand" };

function proofText(p: ReceiptProof): string {
  switch (p.kind) {
    case "permission":
      return p.serviceLabel + "에 준 권한 안";
    case "perTxLimit":
      return "한 번에 쓸 돈 " + formatWon(p.limitAokrw) + " 안";
    case "refundFrom":
      return "보낸 곳: " + p.serviceLabel;
    case "refundTo":
      return "받은 곳: 내 지갑";
    case "sameErrand":
      return "결제했던 기록과 같은 심부름";
  }
}

const isHash = (v: unknown): v is Hex => typeof v === "string" && /^0x[0-9a-fA-F]{64}$/.test(v);

/** 호출 내용(받는 곳, 금액, 데이터)의 짧은 지문 (서명 요청 멱등 키에 들어간다). */
function callDigest(call: { to: Address; data: Hex; value: bigint }): string {
  return keccak256(toBytes(call.to.toLowerCase() + ":" + call.value.toString(10) + ":" + call.data.toLowerCase())).slice(2, 10);
}

/** 서명 요청의 멱등 키가 이 심부름의 것인가: `errandRef`, `errandRef:<지문>`, 새 요청 `errandRef[:<지문>]:r<번호>`. */
function isOwnKey(key: string | undefined, errandRef: string): boolean {
  if (key === undefined) return false;
  return new RegExp("^" + errandRef.toLowerCase() + "(:[0-9a-f]{8})?(" + REQUEST_ROUND_SEPARATOR + "[0-9]+)?$").test(key.toLowerCase());
}

const lower = (v: unknown): string => (typeof v === "string" ? v.toLowerCase() : "");

/** 파우치 4337 EntryPoint의 UserOperationEvent (결제 영수증 판정 7단계). */
const ENTRY_POINT_ABI = parseAbi([
  "event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)",
  "event UserOperationRevertReason(bytes32 indexed userOpHash, address indexed sender, uint256 nonce, bytes revertReason)",
]);

/** 서명 요청을 새로 만드는 시도 상한 (사람이 다시 누를 때마다 한 번). */
const MAX_REQUEST_ROUNDS = 20;
/** 같은 심부름의 새 서명 요청 키: `<errandRef>:r<번호>`. 앱이 준 요청이 이 심부름의 것인지 볼 때 이 모양까지 받는다. */
const REQUEST_ROUND_SEPARATOR = ":r";
/** 거래 해시를 모를 때 로그를 거꾸로 찾는 창 수 상한 (창 하나는 RPC 범위 상한). 못 찾으면 인덱서가 읽을 때 판정한다. */
const MAX_LOG_WINDOWS = 100;

/**
 * 결제 전 검사, 지갑 호출 만들기, 영수증 판정 (payment.md). 서버는 서명도 전송도 하지 않는다.
 * 판정은 체인 읽기(결제 기록, ErrandPaid 로그, 거래 영수증)로만 한다. 앱이 보낸 해시와 핸들은 찾는 길일 뿐이다.
 */
@Injectable()
export class PaymentService {
  private readonly logger = new Logger("Payment");

  constructor(
    @Inject(ChainReader) private readonly chain: ChainReader,
    @Inject(POUCHI_PORT) private readonly pouchi: PouchiPort,
  ) {}

  /** 결제 전 검사: 잔액, 그다음 ErrandRouter `pay` dry run. 보내지 않는다. */
  async preflight(input: PayInput): Promise<PreflightResult> {
    const balance = await this.chain.balance(input.wallet);
    if (balance < input.amountAokrw) return { ok: false, code: "CHAIN_INSUFFICIENT_FUNDS", balanceAokrw: balance, blockedContext: { balanceAokrw: balance } };
    const result = await this.chain.simulate([this.payCall(input)], input.wallet);
    if (result.ok) return { ok: true };
    const { code, named, serviceId } = result.error;
    const { blockedContext, needsGrant } = await this.contextOf(code, named, input);
    return { ok: false, code, chainArgs: named, blockedContext, ...(needsGrant ? { needsGrant } : {}), ...(serviceId === undefined ? {} : { serviceId }) };
  }

  /**
   * 막힘 카드에 쓸 읽은 값. 한도를 안 정한 서비스(서비스 기간 한도 0)는 `needsGrant`다. 안 정한 서비스는 `enabled`도 거짓이라 `pay`가 기간 한도 검사 앞의
   * 4번(`ServiceDisabled`)에서 되돌린다: 기간 한도 오류만 보면 놓친다 (errand-router.md "pay 검사 순서", "0 값").
   */
  private async contextOf(code: AppErrorCode, named: Readonly<Record<string, unknown>>, input: PayInput): Promise<{ blockedContext: BlockedContextValues; needsGrant: boolean }> {
    const blockedContext: BlockedContextValues = {};
    let needsGrant = false;
    if (code === "CHAIN_SERVICE_PERIOD_LIMIT" || code === "CHAIN_SERVICE_DISABLED") {
      const status = await this.chain.router.serviceStatus(input.wallet, input.serviceId as ServiceId);
      needsGrant = status.periodLimit === 0n;
      if (code === "CHAIN_SERVICE_PERIOD_LIMIT") {
        blockedContext.usedAokrw = status.used;
        blockedContext.periodLimitAokrw = status.periodLimit;
      }
    }
    if (code === "CHAIN_PER_TX_LIMIT" && typeof named["max"] === "bigint") blockedContext.perTxLimitAokrw = named["max"];
    return { blockedContext, needsGrant };
  }

  /**
   * 서명 지시 (길 NA): 파우치 서명 요청을 만들고 요약 줄을 붙인다. `errandRef`가 멱등 키라 같은 심부름은 같은 요청이다.
   * 앞 요청이 거절, 기한 지남이면 그 요청은 죽은 것이라 새 키(`errandRef:r1`, ...)로 새 요청을 만든다: 사람이 다시 누른 때만 여기 온다 (자동 재시도 없음, CLAUDE.md 9).
   * 대기 중이거나 승인된 요청은 새로 만들지 않는다 (돈이 움직이는 중일 수 있다).
   */
  async buildPaySign(input: SignStepInput): Promise<SignStep> {
    const call = this.payCall(input);
    const options = {
      title: input.title,
      ...(input.walletId === undefined ? {} : { walletId: input.walletId }),
      ...(input.appId === undefined ? {} : { appId: input.appId }),
      summary: [
        { label: "받는 곳", value: input.payeeLabel },
        { label: "무엇", value: input.what },
        { label: "금액", value: formatWon(input.amountAokrw), tone: "strong" as const, divider: true },
      ],
    };
    // 멱등 키에 호출 내용(금액, 견적 해시가 든 호출 데이터)의 지문을 넣는다: 같은 심부름이라도 내용이 달라졌으면(가격 바뀜) 옛 내용의 요청을 돌려받지 않는다
    const base = input.errandRef + ":" + callDigest(call);
    for (let round = 0; round < MAX_REQUEST_ROUNDS; round += 1) {
      const step = await this.buildSign(call, { ...options, idempotencyKey: round === 0 ? base : base + REQUEST_ROUND_SEPARATOR + round });
      if (step.sign.mode !== "request") return step;
      const status = await this.signingOutcome(step.sign.requestId, input.wallet);
      if (status !== "rejected" && status !== "expired" && status !== "reverted") return step;
    }
    throw new AppError("POUCHI_BUSY", "서명 요청을 새로 만들 수 없다");
  }

  /**
   * 호출 하나를 서명 지시로 (길 NA). 결제 말고 깨우기, 한도 바꾸기, 멈춤도 같은 길이다 (agents, perms가 부른다).
   * 길 NB가 열리면 이 함수만 `mode: 'calls'`를 주는 갈래가 늘어난다 (payment-flow.md 확장 지점).
   */
  async buildSign(
    call: { to: Address; data: Hex; value: bigint },
    options: { idempotencyKey: string; title: string; summary: FactLine[]; walletId?: string; appId?: string },
  ): Promise<SignStep> {
    const request = await this.pouchi.createSignRequest({
      ...call,
      idempotencyKey: options.idempotencyKey,
      title: options.title,
      ...(options.walletId === undefined ? {} : { walletId: options.walletId }),
      ...(options.appId === undefined ? {} : { appId: options.appId }),
    });
    return {
      sign: { mode: "request", requestId: request.requestId, title: options.title, expiresAtMs: request.expiresAtMs },
      summary: options.summary,
    };
  }

  /**
   * 이 지갑이 이 서비스로 한 번에 쓸 수 있는 돈 (진행 카드의 "마루 체인: 한 번에 쓸 돈 ... 안이에요" 줄의 숫자): 서비스 한 번에 한도와 전역 한 번에 한도(모든 agent id 중 가장 낮은 값) 중 정해진 것의 작은 값.
   * `agentIds`는 부르는 쪽이 agents 서비스에서 미리 읽어 넘긴다 (agents가 payment를 쓰니 payment는 agents를 못 부른다). 없으면 힌트 없이 읽는다.
   * 체인에서 못 읽거나 정한 값이 없으면 0 (화면이 그 줄을 만들지 않는다). 읽기만 한다.
   */
  async perTxLimit(wallet: Address, serviceId: ServiceId | string, agentIds?: readonly bigint[]): Promise<bigint> {
    try {
      const status = await this.chain.router.serviceStatus(wallet, serviceId as ServiceId);
      let lowest: bigint | null = status.perTxCap > 0n ? status.perTxCap : null;
      for (const id of agentIds ?? (await this.chain.identity.agentIds(wallet))) {
        const limit = await this.chain.identity.transferLimit(id);
        if (limit !== null && limit > 0n && (lowest === null || limit < lowest)) lowest = limit;
      }
      return lowest ?? 0n;
    } catch {
      return 0n;
    }
  }

  /** 이 지갑의 서비스 한도와 사용량 (체인 값, 읽기만). */
  async serviceStatus(wallet: Address, serviceId: ServiceId | string): ReturnType<ChainReader["router"]["serviceStatus"]> {
    return this.chain.router.serviceStatus(wallet, serviceId as ServiceId);
  }

  /**
   * 서비스 한도를 정하는 서명 지시 (`setServiceLimit`, 길 NA). 구독 시작 카드의 "정하고 시작"이 쓴다 (perms의 한도 서명과 같은 호출).
   * 호출 인자는 서버가 계획에서 채우고 사용자가 지갑에서 승인해야 바뀐다 (서버는 한도를 쓰지 못한다).
   */
  async buildServiceLimitSign(input: {
    serviceId: ServiceId | string;
    enabled: boolean;
    perTxCap: bigint;
    periodLimit: bigint;
    windowSec: number;
    expiresAtMs: number;
    idempotencyKey: string;
    title: string;
    summary: FactLine[];
    walletId?: string;
    appId?: string;
  }): Promise<SignStep> {
    const call = {
      to: this.chain.routerAddress(),
      value: 0n,
      data: encodeFunctionData({
        abi: ERRAND_ROUTER_ABI,
        functionName: "setServiceLimit",
        args: [onchainServiceId(input.serviceId), input.enabled, input.perTxCap, input.periodLimit, BigInt(input.windowSec), BigInt(Math.floor(input.expiresAtMs / 1000))],
      }),
    };
    return this.buildSign(call, { idempotencyKey: input.idempotencyKey, title: input.title, summary: input.summary, ...(input.walletId === undefined ? {} : { walletId: input.walletId }), ...(input.appId === undefined ? {} : { appId: input.appId }) });
  }

  /** 결제 기록에 적힌 받는 곳 (환불 영수증의 "보낸 곳"). 체인 읽기. */
  async payeeOf(errandRef: Hex): Promise<Address> {
    return (await this.chain.router.payment(errandRef)).payee;
  }

  /** 체인의 결제 기록 상태 (그만두기 전에 돈이 이미 나갔는지 본다). 읽기만. */
  async paymentStatus(errandRef: Hex): Promise<"none" | "paid" | "refunded"> {
    return (await this.chain.router.payment(errandRef)).status;
  }

  /**
   * 서명 요청의 지금 상태. 승인된 요청이라도 그 거래 안에서 이 지갑의 userOp이 되돌려졌으면 `reverted`다: 죽은 요청이다 (돈은 안 나갔다).
   * 죽은 요청은 새 요청을 만들게 하고(buildPaySign), 그만두기를 막지 않는다.
   */
  async signingOutcome(requestId: string, wallet: Address): Promise<"pending" | "approved" | "rejected" | "expired" | "reverted"> {
    const r = await this.pouchi.getSigningRequest(requestId);
    if (r.status === "approved" && r.txHash !== undefined && (await this.userOpFailure(r.txHash, wallet)) !== null) return "reverted";
    return r.status;
  }

  /** 서명 요청 상태 (agents가 다시 시도할 때 거절, 기한 지난 요청을 새 키로 바꾸는 데 쓴다). */
  async signingStatus(requestId: string): Promise<"pending" | "approved" | "rejected" | "expired"> {
    return (await this.pouchi.getSigningRequest(requestId)).status;
  }

  /**
   * 결제 뒤 판정 (payment-flow.md 7). 체인 영수증과 이벤트로만 한다. 앱이 보낸 해시와 핸들은 찾는 길일 뿐이다.
   * 먼저 체인을 읽는다. 파우치가 "거절"이라고 해도 체인에 이 errandRef의 결제가 없을 때만 POUCHI_USER_CANCELLED다.
   * 성공은 모두 맞을 때만: 결제 기록과 ErrandPaid 로그 인자가 카드 값과 같고, 거래 영수증이 성공이고,
   * 영수증 안의 UserOperationEvent가 이 지갑의 성공한 userOp이고, (길 NA에서 요청 id를 알면) 파우치 요청이 approved이며 같은 해시다.
   * 체인에 기록이 있는데 카드와 다르거나 증거가 어긋나면 실패로 쓰지 않는다: 풀리지 않은 채 두고(`unknown`) 운영 알림을 남긴다 (체인이 원본이다).
   * 같은 심부름의 판정은 몇 번 해도 같다. 새 요청, 새 결제를 만들지 않는다.
   */
  async judge(input: JudgeInput): Promise<Judgement> {
    const payment = await this.chain.router.payment(input.errandRef);
    // 이 심부름의 요청일 때만 그 상태를 쓴다 (남의 요청, 옛 요청의 거절로 심부름을 실패시키지 않는다)
    const signing = await this.ownRequest(input);
    const earlier = await this.earlierRequests(input);
    if (payment.status === "none") {
      if (signing === "foreign" || signing === null) return { outcome: "unknown" };
      if (signing.status === "rejected") return { outcome: "failed", code: "POUCHI_USER_CANCELLED", reason: "서명을 거절했고 체인에 결제가 없다" };
      // 기한이 지나도록 아무도 승인하지 않았다: 심부름이 서명 중으로 영원히 남지 않게 실패로 둔다 (사람이 다시 누르면 새 요청)
      if (signing.status === "expired") return { outcome: "failed", code: "POUCHI_USER_CANCELLED", reason: "서명 요청 기한이 지났고 체인에 결제가 없다" };
      if (signing.status === "approved" && signing.txHash !== undefined) return (await this.revertedOf(signing.txHash, input)) ?? { outcome: "unknown" };
      return { outcome: "unknown" };
    }

    const sameValues =
      payment.payer.toLowerCase() === input.wallet.toLowerCase() &&
      payment.serviceId.toLowerCase() === onchainServiceId(input.serviceId).toLowerCase() &&
      payment.amount === input.amountAokrw &&
      payment.quoteHash.toLowerCase() === input.quoteHash.toLowerCase();
    if (!sameValues) return this.unresolved(input, "체인의 결제 기록이 카드의 값과 다르다");

    // 앱이 준 해시와 파우치가 알려 준 해시는 찾는 길일 뿐이다: 거래의 로그를 찾은 뒤에도 결제 기록, 영수증과 맞춰 본다
    const hints: Hex[] = [];
    if (signing !== null && signing !== "foreign" && signing.txHash !== undefined) hints.push(signing.txHash);
    for (const e of earlier) if (e.txHash !== undefined) hints.push(e.txHash);
    if (isHash(input.txHash)) hints.push(input.txHash);
    const fact = await this.findLog(input.errandRef, "ErrandPaid", hints);
    if (fact === null) return { outcome: "unknown" };
    const a = fact.args;
    const logMatches =
      lower(a["payer"]) === input.wallet.toLowerCase() &&
      lower(a["serviceId"]) === onchainServiceId(input.serviceId).toLowerCase() &&
      a["amount"] === input.amountAokrw &&
      lower(a["quoteHash"]) === input.quoteHash.toLowerCase() &&
      lower(a["payee"]) === payment.payee.toLowerCase();
    if (!logMatches) return this.unresolved(input, "ErrandPaid 로그 인자가 카드의 값과 다르다");

    const receipt = await this.chain.receipt(fact.txHash);
    if (receipt === null) return { outcome: "unknown" };
    if (receipt.status !== "success") return this.unresolved(input, "결제 기록이 있는데 거래 영수증이 실패다");
    if (!this.userOpSucceeded(receipt.logs, input.wallet)) return this.unresolved(input, "영수증에 이 지갑의 성공한 UserOperationEvent가 없다");

    if (input.requestId !== undefined || input.resultHandle !== undefined) {
      if (signing === "foreign") return this.unresolved(input, "앱이 보낸 서명 요청이 이 심부름의 것이 아니다");
      if (signing === null) return this.unresolved(input, "체인에 결제가 있는데 파우치 요청 상태를 확인하지 못했다");
      // 현재 요청이 아니라 앞선 요청이 뒤늦게 승인돼 결제가 나갔어도 (멱등 키가 이 심부름 것이면) 그 요청의 승인 해시와 맞으면 증거다
      const approvedSame = [signing, ...earlier].some((r) => r.status === "approved" && r.txHash !== undefined && r.txHash.toLowerCase() === fact.txHash.toLowerCase());
      if (!approvedSame) {
        if (signing.status !== "approved" && !earlier.some((r) => r.status === "approved")) return this.unresolved(input, "체인에 결제가 있는데 파우치 요청이 승인 상태가 아니다 (" + signing.status + ")");
        return this.unresolved(input, "파우치가 승인한 해시와 체인의 결제 해시가 다르다");
      }
    }
    return {
      outcome: "confirmed",
      txHash: fact.txHash,
      logIndex: fact.logIndex,
      blockNumber: fact.blockNumber,
      paidAtMs: payment.paidAtMs,
      payee: payment.payee,
      // 서버가 이 판정에서 실제로 확인한 것 (영수증 확인 줄은 이것에서만 만든다)
      checked: { permission: true },
    };
  }

  /**
   * 파우치가 승인한 거래 안에서 이 지갑의 userOp이 되돌려졌는지 본다 (서명은 됐는데 `pay`가 되돌려진 경우: 돈은 안 나갔다).
   * 되돌림 이유(`UserOperationRevertReason`)를 컨트랙트 오류 이름으로 푼다. 거래가 아직 없거나 userOp이 성공이면 null.
   */
  private async revertedOf(txHash: Hex, input: JudgeInput): Promise<Judgement | null> {
    const failure = await this.userOpFailure(txHash, input.wallet);
    if (failure === null) return null;
    const decoded = decodeChainError(failure.reason);
    const { blockedContext } = await this.contextOf(decoded.code, decoded.named, input);
    return { outcome: "reverted", code: decoded.code, chainArgs: decoded.named, blockedContext, txHash, ...(decoded.serviceId === undefined ? {} : { serviceId: decoded.serviceId }) };
  }

  /** 그 거래 안에서 이 지갑의 userOp이 실패했나 (이유 바이트가 있으면 같이). 거래가 아직 없거나 성공이면 null. */
  private async userOpFailure(txHash: Hex, wallet: Address): Promise<{ reason?: Hex } | null> {
    const receipt = await this.chain.receipt(txHash);
    if (receipt === null) return null;
    const entryPoint = this.chain.entryPointAddress().toLowerCase();
    let failed = false;
    let reason: Hex | undefined;
    for (const log of receipt.logs) {
      if (log.address.toLowerCase() !== entryPoint) continue;
      try {
        const [event] = parseEventLogs({ abi: ENTRY_POINT_ABI, logs: [log as never] });
        if (event === undefined || event.args.sender.toLowerCase() !== wallet.toLowerCase()) continue;
        if (event.eventName === "UserOperationEvent" && !event.args.success) failed = true;
        if (event.eventName === "UserOperationRevertReason") reason = event.args.revertReason;
      } catch {
        // 다른 이벤트
      }
    }
    return failed ? (reason === undefined ? {} : { reason }) : null;
  }

  /**
   * 환불 판정: 결제 기록의 상태와 `ErrandRefunded` 로그(결제자가 이 지갑, 같은 심부름)와 성공한 영수증. 환불이 아직이면 모름.
   * 확인한 것만 `checked`에 담는다 (영수증 확인 줄은 이것에서만 만든다).
   */
  async judgeRefund(errandRef: Hex, wallet: Address): Promise<RefundJudgement> {
    const payment = await this.chain.router.payment(errandRef);
    if (payment.status !== "refunded") return { outcome: "unknown" };
    if (payment.payer.toLowerCase() !== wallet.toLowerCase()) return { outcome: "unknown" };
    const fact = await this.findLog(errandRef, "ErrandRefunded");
    if (fact === null) return { outcome: "unknown" };
    if (lower(fact.args["payer"]) !== wallet.toLowerCase() || fact.args["amount"] !== payment.amount) {
      this.logger.error("운영 알림: ErrandRefunded 로그가 결제 기록과 다르다 (심부름 " + errandRef + ")");
      return { outcome: "unknown" };
    }
    const receipt = await this.chain.receipt(fact.txHash);
    if (receipt === null || receipt.status !== "success") return { outcome: "unknown" };
    return {
      outcome: "confirmed",
      txHash: fact.txHash,
      logIndex: fact.logIndex,
      blockNumber: fact.blockNumber,
      amountAokrw: payment.amount,
      atMs: await this.chain.blockTimestampMs(fact.blockNumber),
      checked: { fromPayee: true, toWallet: true, sameErrand: true },
    };
  }

  /**
   * 영수증 글. 짧은 주소, 시간, 금액 글은 서버가 다 만든다 (앱은 자르거나 꾸미지 않는다).
   * 확인 줄(proofs)은 보드 글 그대로이고, 호출한 쪽이 실제로 확인했다고 넘긴 것만 보낸다 (receipt.md 메모).
   */
  toReceipt(input: {
    kind: "pay" | "refund";
    title: string;
    amountAokrw: bigint;
    wallet: Address;
    /** 서비스 표시 이름 ("예약 서비스"). */
    serviceLabel: string;
    /** 서비스 정산 주소 (영수증의 받은 곳, 보낸 곳 글에 짧게 붙는다). */
    payee: Address;
    txHash: Hex;
    atMs: number;
    proofs: readonly ReceiptProof[];
  }): Receipt {
    const mine = "내 지갑 " + shortHex(input.wallet);
    const service = input.serviceLabel + " " + shortHex(input.payee);
    const pay = input.kind === "pay";
    return {
      kind: input.kind,
      amount: (pay ? "" : "+") + formatWon(input.amountAokrw),
      title: input.title,
      proofs: input.proofs.map((p) => proofText(p)),
      fromText: pay ? mine : service,
      toText: pay ? service : mine,
      atText: formatKstDateTime(input.atMs),
      txHashShort: shortHex(input.txHash),
      explorerUrl: explorer.tx(input.txHash),
    };
  }

  /** 판정이 확인한 것에서만 만든 결제 영수증 확인 줄. 본인 인증처럼 이 흐름에서 서버가 확인하지 않은 줄은 만들지 않는다. */
  proofsOf(judged: { checked: { permission: true } }, serviceLabel: string): ReceiptProof[] {
    return judged.checked.permission ? [{ kind: "permission", serviceLabel }] : [];
  }

  /** 환불 영수증 확인 줄: 환불 판정이 실제로 확인한 것에서만 만든다 (보낸 곳, 받은 곳, 같은 심부름). */
  refundProofsOf(judged: { checked: { fromPayee: boolean; toWallet: boolean; sameErrand: boolean } }, serviceLabel: string): ReceiptProof[] {
    const proofs: ReceiptProof[] = [];
    if (judged.checked.fromPayee) proofs.push({ kind: "refundFrom", serviceLabel });
    if (judged.checked.toWallet) proofs.push({ kind: "refundTo" });
    if (judged.checked.sameErrand) proofs.push({ kind: "sameErrand" });
    return proofs;
  }

  private unresolved(input: JudgeInput, why: string): Judgement {
    this.logger.error("운영 알림: 결제 판정을 풀지 못했다 (심부름 " + input.errandRef + "): " + why);
    return { outcome: "unknown" };
  }

  private userOpSucceeded(logs: readonly { address: string; topics: readonly string[]; data: Hex }[], wallet: Address): boolean {
    const entryPoint = this.chain.entryPointAddress().toLowerCase();
    for (const log of logs) {
      if (log.address.toLowerCase() !== entryPoint) continue;
      try {
        const [event] = parseEventLogs({ abi: ENTRY_POINT_ABI, logs: [log as never], eventName: "UserOperationEvent" });
        if (event !== undefined && event.args.sender.toLowerCase() === wallet.toLowerCase() && event.args.success) return true;
      } catch {
        // 다른 이벤트
      }
    }
    return false;
  }

  private payCall(input: PayInput): { to: Address; data: Hex; value: bigint } {
    return {
      to: this.chain.routerAddress(),
      value: input.amountAokrw,
      data: encodeFunctionData({
        abi: ERRAND_ROUTER_ABI,
        functionName: "pay",
        args: [onchainServiceId(input.serviceId), input.errandRef, input.quoteHash],
      }),
    };
  }

  /**
   * 앱이 보낸 요청 id, 결과 핸들을 그대로 믿지 않는다: 파우치가 알려 준 멱등 키가 이 심부름의 errandRef일 때만 그 요청의 상태를 쓴다.
   * 키를 알려 주지 않거나 다르면 "foreign", 파우치가 답하지 못하면 null.
   */
  /** 현재 요청 말고 이 심부름의 앞선 요청들 (키가 이 심부름 것인 것만, 파우치가 답하지 못한 것은 뺀다). */
  private async earlierRequests(input: JudgeInput): Promise<Array<{ status: "pending" | "approved" | "rejected" | "expired"; txHash?: Hex }>> {
    const out: Array<{ status: "pending" | "approved" | "rejected" | "expired"; txHash?: Hex }> = [];
    for (const id of input.requestIds ?? []) {
      if (id === input.requestId) continue;
      try {
        const r = await this.pouchi.getSigningRequest(id);
        if (!isOwnKey(r.idempotencyKey, input.errandRef)) continue;
        out.push(r.txHash === undefined ? { status: r.status } : { status: r.status, txHash: r.txHash });
      } catch {
        // 답하지 못한 요청은 증거로 쓰지 않는다
      }
    }
    return out;
  }

  private async ownRequest(input: JudgeInput): Promise<{ status: "pending" | "approved" | "rejected" | "expired"; txHash?: Hex } | "foreign" | null> {
    if (input.requestId === undefined && input.resultHandle === undefined) return null;
    try {
      const r = input.resultHandle !== undefined ? await this.pouchi.completeBridgeResult(input.resultHandle) : await this.pouchi.getSigningRequest(input.requestId ?? "");
      if (!isOwnKey(r.idempotencyKey, input.errandRef)) return "foreign";
      return r.txHash === undefined ? { status: r.status } : { status: r.status, txHash: r.txHash };
    } catch {
      return null;
    }
  }

  /**
   * 이 심부름의 로그 하나. 거래 해시를 알면(파우치 요청 결과, 앱이 준 힌트) 그 거래의 영수증에서 먼저 찾는다 (범위를 훑지 않는다).
   * 힌트는 찾는 길일 뿐이다: 영수증 안의 로그도 errandRef가 같아야 하고, 호출한 쪽이 결제 기록과 다시 맞춰 본다.
   * 못 찾으면 가장 최근 쪽부터 RPC 범위 상한 크기의 창으로 거꾸로 찾는다 (배포 블록부터 최신까지 한 번에 훑지 않는다). 그래도 없으면 null (인덱서가 읽을 때 판정한다).
   */
  private async findLog(errandRef: Hex, name: "ErrandPaid" | "ErrandRefunded", hints: readonly Hex[] = []): Promise<(LogFact & { args: Record<string, unknown> }) | null> {
    for (const tx of new Set(hints.map((h) => h.toLowerCase() as Hex))) {
      const inTx = (await this.chain.router.txLogs(tx)).find((l) => l.name === name && lower(l.args["errandRef"]) === errandRef.toLowerCase());
      if (inTx !== undefined) return { txHash: inTx.txHash, logIndex: inTx.logIndex, blockNumber: inTx.blockNumber, args: inTx.args };
    }
    const first = this.chain.routerFromBlock();
    let to = (await this.chain.latestBlock()).number;
    for (let window = 0; window < MAX_LOG_WINDOWS && to >= first; window += 1) {
      const from = to - MAX_LOG_BLOCK_RANGE + 1n > first ? to - MAX_LOG_BLOCK_RANGE + 1n : first;
      const log = (await this.chain.router.logs({ fromBlock: from, toBlock: to, errandRef, names: [name] }))[0];
      if (log !== undefined) return { txHash: log.txHash, logIndex: log.logIndex, blockNumber: log.blockNumber, args: log.args };
      to = from - 1n;
    }
    return null;
  }
}
