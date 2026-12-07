// 연결 계약 (docs/wiki/tech/connectors/interface.md). 금액은 aokrw bigint, 시각은 UTC ms.
import type { Address, ErrandKind, Hex32, MockServiceId, MockSwitches, ServiceId } from "@yongi/shared";

export type Hex = `0x${string}`;

/** 사람이 읽는 외부 글. agent 모듈이 <data source>로 감싼다. */
export type ExternalText = { source: ServiceId; text: string };

export interface BaseConnector {
  readonly id: ServiceId;
  readonly kinds: ErrandKind[];
  readonly capabilities: ("searchable" | "payable" | "dataSource")[];
}

export type RecentErrand = { errandRef: string; serviceId: ServiceId; offerRef: string; title: string; atMs: number };

export type SearchConstraints = {
  area?: string;
  date?: string;
  time?: string;
  arriveBy?: string;
  partySize?: number;
  seatCount?: number;
  depStation?: string;
  arrStation?: string;
  maxAmountAokrw?: bigint;
};

export type SearchInput = {
  kind: ErrandKind;
  query?: string;
  constraints: SearchConstraints;
  recent?: RecentErrand[];
  limit?: number;
};

export type Candidate = {
  serviceId: ServiceId;
  offerRef: string;
  title: ExternalText;
  sub?: ExternalText;
  priceAokrw?: bigint;
  available: boolean;
  startAtMs?: number;
  train?: { depStation: string; arrStation: string; depAtMs: number; arrAtMs: number; trainType: string };
  confirmBy?: "online" | "call";
  placeRef?: string;
  fields: Record<string, ExternalText | number | boolean>;
};

export type OfferOption = { id: string; label: ExternalText; priceAokrw?: bigint; available: boolean; startAtMs?: number };
export type CancelPolicy = { cancellableUntilMs: number | null; refundableUntilMs: number | null; text: ExternalText };
export type Offer = Candidate & { options?: OfferOption[]; cancelPolicy?: CancelPolicy };

export type QuoteParams =
  | { kind: "order"; qty: number; optionIds: string[] }
  | { kind: "reservation"; startAtMs: number; partySize: number }
  | { kind: "subscription_charge"; subscriptionId: string; round: number }
  | { kind: "train"; seatClass: string; seatCount: number; together: boolean };

export type QuoteLine = { label: string; qty: number; unitAokrw: bigint; amountAokrw: bigint };

export type Quote = {
  offerRef: string;
  amountAokrw: bigint;
  lines: QuoteLine[];
  expiresAtMs: number;
  quoteHash: Hex32;
  cancelPolicy?: CancelPolicy;
};

export type Hold = { holdRef: string; expiresAtMs: number };

export type PaidProof = {
  errandRef: string;
  txHash: Hex;
  logIndex: number;
  payer: Address;
  amountAokrw: bigint;
  quoteHash: Hex32;
  paidAtMs: number;
};

export type ExternalSubstep =
  | "accepted" | "cooking" | "delivering" | "arrived"
  | "held" | "confirmed_by_shop" | "upcoming" | "visited"
  | "ticketed" | "departed";

export type ExternalStatus = {
  substep?: ExternalSubstep;
  nextStepAtMs?: number;
  outcome?: "done" | "rejected";
};

export type Placement = ExternalStatus & {
  externalRef: string;
  info?: { label: string; value: ExternalText }[];
};

export type CancelResult =
  | { cancelled: true; refundable: boolean }
  | { cancelled: false; reason: "too_late" | "already_done" };

export type ConnectionHandle = {
  connectionId: string;
  serviceId: "google-calendar";
  accessToken: string;
  expiresAtMs: number;
  scopes: string[];
};

export type OfferLookup = { get(serviceId: ServiceId, offerRef: string): Promise<Offer> };

/**
 * 서버 mocks 모듈이 넣어 주는 포트 (tech/server/modules/mocks.md: switches, state, refund).
 * 목 상태는 연결 패키지 메모리에 두지 않고 여기에만 쓴다. state 값은 JSON으로 저장되므로 bigint를 문자열로 담는다.
 * 위키는 이름만 정해 두었고 모양은 이 패키지가 처음 적었다 (mocks 모듈이 이 모양을 맞춘다).
 */
export interface MockPort {
  switches(serviceId: MockServiceId): Promise<MockSwitches>;
  state: {
    get(serviceId: MockServiceId, errandRef: string): Promise<unknown>;
    put(serviceId: MockServiceId, errandRef: string, value: unknown): Promise<void>;
  };
  /** 원래 결제한 지갑으로만 돌아간다 (ErrandRouter.refund). 두 번째 환불은 NotPaid로 거절된다 (mocks.md: INTERNAL). 연결은 상태로 환불 여부를 먼저 보고 다시 부르지 않는다. */
  refund(serviceId: MockServiceId, errandRef: string): Promise<void>;
}

export type ConnectorCtx = {
  userId: string;
  connection?: ConnectionHandle;
  mock?: MockPort;
  lookup?: OfferLookup;
  now: Date;
  signal: AbortSignal;
};

export interface SearchableConnector extends BaseConnector {
  search(input: SearchInput, ctx: ConnectorCtx): Promise<Candidate[]>;
  getOffer(offerRef: string, ctx: ConnectorCtx): Promise<Offer>;
}

export interface PayableConnector extends BaseConnector {
  readonly onchainServiceId: Hex32;
  quote(offerRef: string, params: QuoteParams, ctx: ConnectorCtx): Promise<Quote>;
  /** 찾는 쪽(시간표)이 모르는 선택지(열차 좌석 등급과 한 장 값)를 결제 쪽이 알려 준다. 있으면 get_offer가 후보에 붙인다. */
  offerOptions?(offerRef: string, ctx: ConnectorCtx): Promise<OfferOption[]>;
  hold?(errandRef: string, quote: Quote, ctx: ConnectorCtx): Promise<Hold>;
  place(errandRef: string, quote: Quote, paid: PaidProof, ctx: ConnectorCtx): Promise<Placement>;
  cancel?(errandRef: string, ctx: ConnectorCtx): Promise<CancelResult>;
  status?(errandRef: string, ctx: ConnectorCtx): Promise<ExternalStatus>;
}

export interface DataSourceConnector<T> extends BaseConnector {
  read(range: { fromMs: number; toMs: number }, ctx: ConnectorCtx): Promise<T[]>;
}

export type CalendarItem = {
  idHash: string;
  title: ExternalText;
  startMs: number;
  endMs: number;
  location?: ExternalText;
  attendeeCount: number;
};
