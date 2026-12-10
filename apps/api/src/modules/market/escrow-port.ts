import { encodeFunctionData } from "viem";
import type { Hex } from "viem";
import type { MarketTerms } from "@yongi/shared";
import { MARKET_ESCROW_ABI } from "../chain/abi";

/**
 * MarketEscrow 호출 (escrow.md). 서버 운영자 키가 대신 보내는 상태 바꾸기: 열기, 건넸어, 받았어, 이의, 풀기, 노쇼 환불, 판정, 다시 잡기(reschedule), 판매자가 접기(cancelBySeller, Y-40).
 * 운영자도 판정자도 받는 주소와 금액을 정하지 못한다 (컨트랙트가 방향만 받는다). 이 파일은 호출 모양(calldata)만 만든다.
 */
export type EscrowCall =
  | { fn: "open"; terms: MarketTerms }
  | { fn: "markShipped" | "markReceived" | "dispute" | "release" | "refundUnshipped" | "refundUnopened" | "cancelBySeller"; ref: Hex }
  | { fn: "resolve"; ref: Hex; toSeller: boolean }
  /** 건넬 기한을 새 값(유닉스 초)으로 미룬다. 돈은 움직이지 않는다 (컨트랙트가 운영자만, Funded만, 횟수 한도를 지킨다). */
  | { fn: "reschedule"; ref: Hex; newShipBy: number };

export function encodeEscrowCall(call: EscrowCall): Hex {
  switch (call.fn) {
    case "open":
      return encodeFunctionData({
        abi: MARKET_ESCROW_ABI,
        functionName: "open",
        args: [{ errandRef: call.terms.errandRef as Hex, seller: call.terms.seller as Hex, amount: call.terms.amountAokrw, shipBy: BigInt(call.terms.shipBy), listingHash: call.terms.listingHash as Hex }],
      });
    case "resolve":
      return encodeFunctionData({ abi: MARKET_ESCROW_ABI, functionName: "resolve", args: [call.ref, call.toSeller] });
    case "reschedule":
      return encodeFunctionData({ abi: MARKET_ESCROW_ABI, functionName: "reschedule", args: [call.ref, BigInt(call.newShipBy)] });
    default:
      return encodeFunctionData({ abi: MARKET_ESCROW_ABI, functionName: call.fn, args: [call.ref] });
  }
}

/**
 * 보냈는지 알 수 없다 (영수증을 기다리다 시간이 지났거나, 보내는 도중 연결이 끊겼다). 거래가 체인에 올라갔을 수도 있다.
 * 받은 쪽은 DB를 바꾸지도, 같은 호출을 다시 보내지도 않고 체인 상태를 다시 읽어 맞춘다 (market.reconcile).
 */
export class EscrowUnknownError extends Error {
  constructor(readonly fn: string, readonly txHash?: string) {
    super("에스크로 " + fn + " 결과를 알 수 없다 (체인을 다시 읽어 맞춘다)");
    this.name = "EscrowUnknownError";
  }
}

/** 에스크로 호출 보내는 곳 (실제는 EscrowOperator, 시험은 가짜). 돌려주는 것은 거래 해시. */
export interface EscrowPort {
  send(call: EscrowCall): Promise<Hex>;
}
export const ESCROW_PORT = "ESCROW_PORT";
