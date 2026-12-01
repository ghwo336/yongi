import { Inject, Injectable } from "@nestjs/common";
import type { Address, AppErrorCode, FactLine, Receipt, ServiceId, SignStep } from "@yongi/shared";
import { explorer, formatKstDateTime, formatWon, onchainServiceId } from "@yongi/shared";
import { encodeFunctionData } from "viem";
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

export type PreflightResult = { ok: true } | { ok: false; code: AppErrorCode; facts: FactLine[]; serviceId?: Hex };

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
  | ({ outcome: "confirmed"; paidAtMs: number } & LogFact)
  | { outcome: "failed"; code: AppErrorCode; reason: string }
  | { outcome: "unknown" };

export type RefundJudgement = ({ outcome: "confirmed"; atMs: number; amountAokrw: bigint } & LogFact) | { outcome: "unknown" };

/**
 * 결제 전 검사, 지갑 호출 만들기, 영수증 판정 (payment.md). 서버는 서명도 전송도 하지 않는다.
 * 판정은 체인 읽기(결제 기록, ErrandPaid 로그, 거래 영수증)로만 한다. 앱이 보낸 해시와 핸들은 찾는 길일 뿐이다.
 */
@Injectable()
export class PaymentService {
  constructor(
    @Inject(ChainReader) private readonly chain: ChainReader,
    @Inject(POUCHI_PORT) private readonly pouchi: PouchiPort,
  ) {}

  /** 결제 전 검사: 잔액, 그다음 ErrandRouter `pay` dry run. 보내지 않는다. */
  async preflight(input: PayInput): Promise<PreflightResult> {
    const balance = await this.chain.balance(input.wallet);
    if (balance < input.amountAokrw) {
      return {
        ok: false,
        code: "CHAIN_INSUFFICIENT_FUNDS",
        facts: [
          { label: "내 지갑 잔액", value: formatWon(balance) },
          { label: "이번 금액", value: formatWon(input.amountAokrw), tone: "danger" },
        ],
      };
    }
    const result = await this.chain.simulate([this.payCall(input)], input.wallet);
    if (result.ok) return { ok: true };
    const { code, facts, serviceId } = result.error;
    return { ok: false, code, facts, ...(serviceId === undefined ? {} : { serviceId }) };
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

  /** 서명 요청 상태 (agents가 다시 시도할 때 거절, 기한 지난 요청을 새 키로 바꾸는 데 쓴다). */
  async signingStatus(requestId: string): Promise<"pending" | "approved" | "rejected" | "expired"> {
    return (await this.pouchi.getSigningRequest(requestId)).status;
  }

  /**
   * 결제 뒤 판정. 서명 요청이 거절되면 실패. 그 밖에는 체인의 결제 기록과 ErrandPaid 로그가 카드의 값과 같을 때만 성공:
   * 결제자가 이 지갑, 서비스, 금액, quoteHash가 같고 거래 영수증이 성공이어야 한다. 기록이 없으면 모름.
   * 같은 심부름의 판정은 몇 번 해도 같다. 새 요청, 새 결제를 만들지 않는다.
   */
  async judge(input: JudgeInput): Promise<Judgement> {
    const signing = await this.requestStatusOf(input);
    if (signing === "rejected") return { outcome: "failed", code: "POUCHI_USER_CANCELLED", reason: "서명을 거절했다" };

    const payment = await this.chain.router.payment(input.errandRef);
    if (payment.status === "none") return { outcome: "unknown" };

    const matches =
      payment.payer.toLowerCase() === input.wallet.toLowerCase() &&
      payment.serviceId.toLowerCase() === onchainServiceId(input.serviceId).toLowerCase() &&
      payment.amount === input.amountAokrw &&
      payment.quoteHash.toLowerCase() === input.quoteHash.toLowerCase();
    if (!matches) return { outcome: "failed", code: "INTERNAL", reason: "체인의 결제 기록이 카드의 값과 다르다" };

    const fact = await this.findLog(input.errandRef, "ErrandPaid");
    if (fact === null) return { outcome: "unknown" };
    const receipt = await this.chain.receipt(fact.txHash);
    if (receipt === null) return { outcome: "unknown" };
    if (receipt.status !== "success") return { outcome: "failed", code: "INTERNAL", reason: "거래 영수증이 실패다" };
    return { outcome: "confirmed", ...fact, paidAtMs: payment.paidAtMs };
  }

  /** 환불 판정: `ErrandRefunded` 로그와 결제 기록의 상태. 환불이 아직이면 모름. */
  async judgeRefund(errandRef: Hex): Promise<RefundJudgement> {
    const payment = await this.chain.router.payment(errandRef);
    if (payment.status !== "refunded") return { outcome: "unknown" };
    const fact = await this.findLog(errandRef, "ErrandRefunded");
    if (fact === null) return { outcome: "unknown" };
    const receipt = await this.chain.receipt(fact.txHash);
    if (receipt === null || receipt.status !== "success") return { outcome: "unknown" };
    return { outcome: "confirmed", ...fact, amountAokrw: payment.amount, atMs: await this.chain.blockTimestampMs(fact.blockNumber) };
  }

  /** 영수증 글. 짧은 주소, 시간, 금액 글은 서버가 다 만든다 (앱은 자르거나 꾸미지 않는다). */
  toReceipt(input: { kind: "pay" | "refund"; title: string; amountAokrw: bigint; wallet: Address; payeeLabel: string; txHash: Hex; atMs: number }): Receipt {
    const mine = "내 지갑 " + shortHex(input.wallet);
    const pay = input.kind === "pay";
    return {
      kind: input.kind,
      amount: (pay ? "" : "+") + formatWon(input.amountAokrw),
      title: input.title,
      proofs: pay
        ? ["내 지갑에서 나간 결제예요", "카드에 보인 금액과 같아요", "같은 심부름은 한 번만 결제돼요"]
        : ["결제했던 내 지갑으로 돌아왔어요", "결제한 금액과 같아요"],
      fromText: pay ? mine : input.payeeLabel,
      toText: pay ? input.payeeLabel : mine,
      atText: formatKstDateTime(input.atMs),
      txHashShort: shortHex(input.txHash),
      explorerUrl: explorer.tx(input.txHash),
    };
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

  private async requestStatusOf(input: JudgeInput): Promise<"pending" | "approved" | "rejected" | "expired" | "none"> {
    try {
      if (input.resultHandle !== undefined) return (await this.pouchi.completeBridgeResult(input.resultHandle)).status;
      if (input.requestId !== undefined) return (await this.pouchi.getSigningRequest(input.requestId)).status;
    } catch {
      // 파우치가 요청 상태를 못 알려 줘도 체인 기록이 기준이다. 상태를 모르면 체인만 본다.
    }
    return "none";
  }

  private async findLog(errandRef: Hex, name: "ErrandPaid" | "ErrandRefunded"): Promise<LogFact | null> {
    const latest = await this.chain.latestBlock();
    const logs = await this.chain.router.logs({ fromBlock: this.chain.routerFromBlock(), toBlock: latest.number, errandRef, names: [name] });
    const log = logs[0];
    if (log === undefined) return null;
    return { txHash: log.txHash, logIndex: log.logIndex, blockNumber: log.blockNumber };
  }
}
