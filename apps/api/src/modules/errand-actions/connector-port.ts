import type { Hex } from "viem";

/**
 * errand-actions가 연결 모듈에 기대는 호출 (connectors.md "호출 감싸기", connectors/interface.md `PayableConnector`).
 * 시간 제한 8초, 중단 신호, `ConnectorError` -> `AppError(AppErrorCode)` 바꾸기는 connectors 모듈이 한다 (errors.md "연결 오류").
 * 이 파일의 모양은 interface.md 타입의 사본이다 (패키지 의존을 만들지 않는다). 금액은 aokrw bigint, 시각은 ms.
 * `errandRef`는 심부름 id (UUID v7)다. 체인 결제 키(bytes32)가 아니다.
 *
 * 연결 레인이 `ConnectorsService`에 이 이름과 인자 순서로 구현한다 (connectors.md "내보내는 것"). 아직 없으면 `connectorCalls()`가 SERVICE_UNAVAILABLE을 던진다 (없는 데이터를 지어내지 않는다).
 */
export type PortQuote = {
  offerRef: string;
  amountAokrw: bigint;
  lines: Array<{ label: string; qty: number; unitAokrw: bigint; amountAokrw: bigint }>;
  expiresAtMs: number;
  quoteHash: Hex;
  /** 연결이 준 취소 정책 (예약의 환불 기한). 없으면 없다. */
  cancelPolicy?: PortCancelPolicy;
};

/** 견적의 취소 정책 (예약: 환불 기한). 연결의 `Quote.cancelPolicy` 중 서버가 쓰는 것만. */
export type PortCancelPolicy = { cancellableUntilMs: number | null; refundableUntilMs: number | null };
export type PortHold = { holdRef: string; expiresAtMs: number };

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
  quote(userId: string, serviceId: string, offerRef: string, params: Record<string, unknown>): Promise<PortQuote>;
  place(userId: string, serviceId: string, errandRef: string, quote: PortQuote, paid: PortPaidProof): Promise<PortPlacement>;
  status(userId: string, serviceId: string, errandRef: string): Promise<PortStatus>;
  cancel(userId: string, serviceId: string, errandRef: string): Promise<PortCancel>;
  /** 접수 상태가 없는 결제의 환불 (접수 실패, 결제 뒤 그만둠). 목 서비스만, 실제 서비스는 SERVICE_UNAVAILABLE. */
  refundUnplaced(serviceId: string, errandRef: string): Promise<void>;
  /** 자리 보류 (예약, 10분). 같은 errandRef와 견적은 같은 보류. 보류를 지원하지 않는 연결은 SERVICE_UNAVAILABLE. */
  hold(userId: string, serviceId: string, errandRef: string, quote: PortQuote): Promise<PortHold>;
}
