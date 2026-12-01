import type { Hex } from "viem";

/**
 * errand-actions가 연결 모듈에 기대는 호출 (connectors.md "호출 감싸기", connectors/interface.md `PayableConnector`).
 * 시간 제한 8초, 중단 신호, `ConnectorError` -> `AppError(AppErrorCode)` 바꾸기는 connectors 모듈이 한다 (errors.md "연결 오류").
 * 이 파일의 모양은 interface.md 타입의 사본이다 (패키지 의존을 만들지 않는다). 금액은 aokrw bigint, 시각은 ms.
 * `errandRef`는 심부름 id (UUID v7)다. 체인 결제 키(bytes32)가 아니다.
 *
 * 연결 레인이 `ConnectorsService`에 이 메서드들을 구현한다. 아직 없으면 `connectorCalls()`가 SERVICE_UNAVAILABLE을 던진다 (없는 데이터를 지어내지 않는다).
 */
export type PortQuote = {
  offerRef: string;
  amountAokrw: bigint;
  lines: Array<{ label: string; qty: number; unitAokrw: bigint; amountAokrw: bigint }>;
  expiresAtMs: number;
  quoteHash: Hex;
};

export type PortPaidProof = {
  errandRef: string;
  txHash: Hex;
  logIndex: number;
  payer: Hex;
  amountAokrw: bigint;
  quoteHash: Hex;
  paidAtMs: number;
};

export type PortStatus = {
  /** 주문: accepted, cooking, delivering, arrived. 예약, 열차 값은 interface.md `ExternalSubstep`. */
  substep?: string;
  nextStepAtMs?: number;
  /** done -> external_done 사건, rejected(가게 거절) -> 환불. */
  outcome?: "done" | "rejected";
};
export type PortPlacement = PortStatus & { externalRef: string };
export type PortCancel = { cancelled: true; refundable: boolean } | { cancelled: false; reason: "too_late" | "already_done" };

export interface ConnectorCalls {
  quote(input: { userId: string; serviceId: string; offerRef: string; params: Record<string, unknown> }): Promise<PortQuote>;
  place(input: { userId: string; serviceId: string; errandRef: string; quote: PortQuote; paid: PortPaidProof }): Promise<PortPlacement>;
  status(input: { userId: string; serviceId: string; errandRef: string }): Promise<PortStatus>;
  cancel(input: { userId: string; serviceId: string; errandRef: string }): Promise<PortCancel>;
}
