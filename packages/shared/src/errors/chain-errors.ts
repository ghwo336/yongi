import type { AppErrorCode } from "./codes";

/**
 * 컨트랙트 오류 이름 → AppErrorCode (docs/wiki/tech/money/errors.md 표와 같아야 한다. 표가 바뀌면 같은 작업에서 고친다).
 * 사용자 원인이 아닌 것(서버 버그, 배포 설정, 목 서비스 키)은 INTERNAL.
 */

/** ErrandRouter 오류 17개 (contracts/errand-router.md 오류 이름 전부). */
export const ROUTER_ERROR_CODES = {
  WalletPaused: "CHAIN_PAUSED",
  NotEnrolled: "CHAIN_NOT_ENROLLED",
  NoAgentIdentity: "CHAIN_NOT_ENROLLED",
  ServiceInactive: "SERVICE_UNAVAILABLE",
  ServiceDisabled: "CHAIN_SERVICE_DISABLED",
  ServiceExpired: "CHAIN_SERVICE_EXPIRED",
  BadAmount: "INTERNAL",
  BadWindow: "INTERNAL",
  ExceededServicePerTx: "CHAIN_SERVICE_PER_TX",
  ExceededServicePeriodLimit: "CHAIN_SERVICE_PERIOD_LIMIT",
  ErrandExists: "CHAIN_DUPLICATE_ERRAND",
  NotPayee: "INTERNAL",
  NotPaid: "INTERNAL",
  TransferFailed: "INTERNAL",
  RegistryNotSet: "INTERNAL",
  ServiceExists: "INTERNAL",
  ZeroPayee: "INTERNAL",
} as const satisfies Record<string, AppErrorCode>;
export type RouterErrorName = keyof typeof ROUTER_ERROR_CODES;

/** MarketEscrow 오류 (contracts/escrow.md). */
export const ESCROW_ERROR_CODES = {
  BadTerms: "INTERNAL",
  NotFunded: "INTERNAL",
  WrongState: "INTERNAL",
  TooEarly: "INTERNAL",
  TooLate: "MARKET_DISPUTE_CLOSED",
  NotResolver: "INTERNAL",
  NotParty: "INTERNAL",
  BadSignature: "INTERNAL",
  ShipDeadlinePassed: "MARKET_DEAL_EXPIRED",
  TransferFailed: "INTERNAL",
} as const satisfies Record<string, AppErrorCode>;
export type EscrowErrorName = keyof typeof ESCROW_ERROR_CODES;

/**
 * 마루 PCL 오류 이름. 1a는 이름만 맞춘다. 테스트넷에서 녹화한 되돌림 바이트와 CHAIN_KYC의 실제 이름은 1b.
 * (확인 필요: 마루 코어, CHAIN_KYC 오류 이름)
 */
export const PCL_ERROR_CODES = {
  ExceededAgentTransferLimit: "CHAIN_PER_TX_LIMIT",
  AgentTransferLimitMetadataInvalid: "CHAIN_LIMIT_UNSET",
} as const satisfies Record<string, AppErrorCode>;
export type PclErrorName = keyof typeof PCL_ERROR_CODES;

/**
 * 이름 없이 오는 되돌림 4바이트 선택자 → AppErrorCode (errors.md CHAIN_LIMIT_UNSET 줄: "empty metadata value", 0x7365bf4c).
 * 1b에서 테스트넷 녹화 바이트로 다시 맞춘다. (확인 필요: 마루 코어)
 */
export const PCL_ERROR_SELECTOR_CODES = {
  "0x7365bf4c": "CHAIN_LIMIT_UNSET",
} as const satisfies Record<string, AppErrorCode>;

/** 되돌림 데이터(0x...)의 앞 4바이트로 PCL 오류를 찾는다. 모르면 undefined. */
export function codeForPclSelector(revertData: string): AppErrorCode | undefined {
  const selector = revertData.slice(0, 10).toLowerCase();
  return Object.hasOwn(PCL_ERROR_SELECTOR_CODES, selector)
    ? (PCL_ERROR_SELECTOR_CODES as Record<string, AppErrorCode>)[selector]
    : undefined;
}

/** ConnectorError → AppErrorCode (errors.md "연결 오류"). */
export const CONNECTOR_ERROR_CODES = {
  UNAVAILABLE: "SERVICE_UNAVAILABLE",
  RATE_LIMITED: "SERVICE_UNAVAILABLE",
  NOT_FOUND: "OFFER_NOT_FOUND",
  SOLD_OUT: "OFFER_SOLD_OUT",
  PRICE_CHANGED: "QUOTE_CHANGED",
  AUTH_EXPIRED: "CONNECTION_EXPIRED",
} as const satisfies Record<string, AppErrorCode>;
export type ConnectorErrorName = keyof typeof CONNECTOR_ERROR_CODES;

export type ChainErrorSource = "router" | "escrow" | "pcl";

const TABLES: Record<ChainErrorSource, Readonly<Record<string, AppErrorCode>>> = {
  router: ROUTER_ERROR_CODES,
  escrow: ESCROW_ERROR_CODES,
  pcl: PCL_ERROR_CODES,
};

/** 오류 이름을 코드로. 모르는 이름은 INTERNAL (원인을 모를 때 그럴듯한 이유를 붙이지 않는다). */
export function codeForChainError(source: ChainErrorSource, name: string): AppErrorCode {
  const table = TABLES[source];
  return Object.hasOwn(table, name) ? (table[name] ?? "INTERNAL") : "INTERNAL";
}

export function codeForConnectorError(name: string): AppErrorCode {
  return Object.hasOwn(CONNECTOR_ERROR_CODES, name)
    ? ((CONNECTOR_ERROR_CODES as Record<string, AppErrorCode>)[name] ?? "INTERNAL")
    : "INTERNAL";
}
