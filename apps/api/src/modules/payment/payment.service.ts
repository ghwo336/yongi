import { Inject, Injectable, Logger } from "@nestjs/common";
import type { Address, AppErrorCode, FactLine, Receipt, ServiceId, SignStep } from "@yongi/shared";
import { explorer, formatKstDateTime, formatWon, onchainServiceId } from "@yongi/shared";
import { encodeFunctionData, parseAbi, parseEventLogs } from "viem";
import type { Hex } from "viem";
import { ChainReader } from "../chain/chain-reader";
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
      blockedContext: { periodLimitAokrw?: bigint; usedAokrw?: bigint; perTxLimitAokrw?: bigint; balanceAokrw?: bigint };
    };

export type SignStepInput = PayInput & {
  /** 서명 창 제목. */
  title: string;
  /** 요약 판: 받는 곳(서비스 표시 이름)과 무엇. 금액은 이 모듈이 서버 값으로 쓴다. */
  payeeLabel: string;
  what: string;
};

export type JudgeInput = PayInput & {
  /** 길 NA: 서명 요청 id. 서버가 요청 상태를 본다. */
  requestId?: string;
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

const lower = (v: unknown): string => (typeof v === "string" ? v.toLowerCase() : "");

/** 파우치 4337 EntryPoint의 UserOperationEvent (결제 영수증 판정 7단계). */
const ENTRY_POINT_ABI = parseAbi([
  "event UserOperationEvent(bytes32 indexed userOpHash, address indexed sender, address indexed paymaster, uint256 nonce, bool success, uint256 actualGasCost, uint256 actualGasUsed)",
]);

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
    const blockedContext: { periodLimitAokrw?: bigint; usedAokrw?: bigint; perTxLimitAokrw?: bigint } = {};
    let needsGrant = false;
    if (code === "CHAIN_SERVICE_PERIOD_LIMIT") {
      const status = await this.chain.router.serviceStatus(input.wallet, input.serviceId as ServiceId);
      blockedContext.usedAokrw = status.used;
      blockedContext.periodLimitAokrw = status.periodLimit;
      needsGrant = status.periodLimit === 0n;
    }
    if (code === "CHAIN_PER_TX_LIMIT" && typeof named["max"] === "bigint") blockedContext.perTxLimitAokrw = named["max"];
    return { ok: false, code, chainArgs: named, blockedContext, ...(needsGrant ? { needsGrant } : {}), ...(serviceId === undefined ? {} : { serviceId }) };
  }

  /** 서명 지시 (길 NA): 파우치 서명 요청을 만들고 요약 줄을 붙인다. `errandRef`가 멱등 키라 같은 심부름은 같은 요청이다. */
  async buildPaySign(input: SignStepInput): Promise<SignStep> {
    return this.buildSign(this.payCall(input), {
      idempotencyKey: input.errandRef,
      title: input.title,
      summary: [
        { label: "받는 곳", value: input.payeeLabel },
        { label: "무엇", value: input.what },
        { label: "금액", value: formatWon(input.amountAokrw), tone: "strong", divider: true },
      ],
    });
  }

  /**
   * 호출 하나를 서명 지시로 (길 NA). 결제 말고 깨우기, 한도 바꾸기, 멈춤도 같은 길이다 (agents, perms가 부른다).
   * 길 NB가 열리면 이 함수만 `mode: 'calls'`를 주는 갈래가 늘어난다 (payment-flow.md 확장 지점).
   */
  async buildSign(
    call: { to: Address; data: Hex; value: bigint },
    options: { idempotencyKey: string; title: string; summary: FactLine[] },
  ): Promise<SignStep> {
    const request = await this.pouchi.createSignRequest({ ...call, idempotencyKey: options.idempotencyKey, title: options.title });
    return {
      sign: { mode: "request", requestId: request.requestId, title: options.title, expiresAtMs: request.expiresAtMs },
      summary: options.summary,
    };
  }

  /** 결제 기록에 적힌 받는 곳 (환불 영수증의 "보낸 곳"). 체인 읽기. */
  async payeeOf(errandRef: Hex): Promise<Address> {
    return (await this.chain.router.payment(errandRef)).payee;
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
    if (payment.status === "none") {
      // 이 심부름의 요청일 때만 그 상태를 쓴다 (남의 요청, 옛 요청의 거절로 심부름을 실패시키지 않는다)
      const signing = await this.ownRequest(input);
      if (signing !== "foreign" && signing !== null && signing.status === "rejected") {
        return { outcome: "failed", code: "POUCHI_USER_CANCELLED", reason: "서명을 거절했고 체인에 결제가 없다" };
      }
      return { outcome: "unknown" };
    }

    const sameValues =
      payment.payer.toLowerCase() === input.wallet.toLowerCase() &&
      payment.serviceId.toLowerCase() === onchainServiceId(input.serviceId).toLowerCase() &&
      payment.amount === input.amountAokrw &&
      payment.quoteHash.toLowerCase() === input.quoteHash.toLowerCase();
    if (!sameValues) return this.unresolved(input, "체인의 결제 기록이 카드의 값과 다르다");

    const fact = await this.findLog(input.errandRef, "ErrandPaid");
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
      const signing = await this.ownRequest(input);
      if (signing === "foreign") return this.unresolved(input, "앱이 보낸 서명 요청이 이 심부름의 것이 아니다");
      if (signing === null) return this.unresolved(input, "체인에 결제가 있는데 파우치 요청 상태를 확인하지 못했다");
      if (signing.status !== "approved") return this.unresolved(input, "체인에 결제가 있는데 파우치 요청이 승인 상태가 아니다 (" + signing.status + ")");
      if (signing.txHash === undefined || signing.txHash.toLowerCase() !== fact.txHash.toLowerCase()) {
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
  private async ownRequest(input: JudgeInput): Promise<{ status: "pending" | "approved" | "rejected" | "expired"; txHash?: Hex } | "foreign" | null> {
    if (input.requestId === undefined && input.resultHandle === undefined) return null;
    try {
      const r = input.resultHandle !== undefined ? await this.pouchi.completeBridgeResult(input.resultHandle) : await this.pouchi.getSigningRequest(input.requestId ?? "");
      if (r.idempotencyKey?.toLowerCase() !== input.errandRef.toLowerCase()) return "foreign";
      return r.txHash === undefined ? { status: r.status } : { status: r.status, txHash: r.txHash };
    } catch {
      return null;
    }
  }

  private async findLog(errandRef: Hex, name: "ErrandPaid" | "ErrandRefunded"): Promise<(LogFact & { args: Record<string, unknown> }) | null> {
    const latest = await this.chain.latestBlock();
    const logs = await this.chain.router.logs({ fromBlock: this.chain.routerFromBlock(), toBlock: latest.number, errandRef, names: [name] });
    const log = logs[0];
    if (log === undefined) return null;
    return { txHash: log.txHash, logIndex: log.logIndex, blockNumber: log.blockNumber, args: log.args };
  }
}
