// 시험과 개발용 도우미. 실제 서버는 mocks 모듈이 MockPort를 구현한다. 여기 메모리 구현은 시험에서만 쓴다.
import type { Address, Hex32, MockServiceId, MockSwitches } from "@yongi/shared";
import { computeQuoteHash } from "./quote-hash";
import type { ConnectorCtx, MockPort, OfferLookup, PaidProof, Quote } from "./types";
import type { ServiceId } from "@yongi/shared";

export const DEFAULT_TEST_SWITCHES: MockSwitches = {
  enabled: true,
  rejectRate: 0,
  soldOutRate: 0,
  priceChanged: false,
};

export type MemoryMockPort = MockPort & {
  setSwitches(serviceId: MockServiceId, patch: Partial<MockSwitches>): void;
  refunds: { serviceId: MockServiceId; errandRef: string }[];
  states: Map<string, unknown>;
};

export function createMemoryMockPort(): MemoryMockPort {
  const switches = new Map<MockServiceId, MockSwitches>();
  const states = new Map<string, unknown>();
  const refunds: { serviceId: MockServiceId; errandRef: string }[] = [];
  return {
    refunds,
    states,
    setSwitches(serviceId, patch) {
      switches.set(serviceId, { ...(switches.get(serviceId) ?? DEFAULT_TEST_SWITCHES), ...patch });
    },
    switches(serviceId) {
      return Promise.resolve(switches.get(serviceId) ?? DEFAULT_TEST_SWITCHES);
    },
    state: {
      get(serviceId, errandRef) {
        const value = states.get(serviceId + ":" + errandRef);
        // 저장소는 JSON이다: 꺼낼 때마다 복사해 연결이 메모리 객체를 붙들지 못하게 한다
        return Promise.resolve(value === undefined ? null : (JSON.parse(JSON.stringify(value)) as unknown));
      },
      put(serviceId, errandRef, value) {
        states.set(serviceId + ":" + errandRef, JSON.parse(JSON.stringify(value)) as unknown);
        return Promise.resolve();
      },
    },
    refund(serviceId, errandRef) {
      // 실제 포트처럼: 이미 환불한 errandRef의 두 번째 환불은 거절한다 (ErrandRouter NotPaid, mocks.md: INTERNAL)
      if (refunds.some((r) => r.serviceId === serviceId && r.errandRef === errandRef)) {
        return Promise.reject(new Error("NotPaid: 이미 환불한 errandRef"));
      }
      refunds.push({ serviceId, errandRef });
      return Promise.resolve();
    },
  };
}

/** 2026-12-05 12:00 KST (토요일). 시험 기준 시각. */
export const TEST_NOW_MS = Date.UTC(2026, 11, 5, 3, 0, 0);

export function makeCtx(
  overrides: Partial<ConnectorCtx> & { mock?: MockPort; lookup?: OfferLookup } = {},
): ConnectorCtx & { mock: MockPort } {
  return {
    userId: "user-test",
    now: new Date(TEST_NOW_MS),
    signal: new AbortController().signal,
    mock: createMemoryMockPort(),
    ...overrides,
  } as ConnectorCtx & { mock: MockPort };
}

export function at(ctx: ConnectorCtx, deltaMs: number): ConnectorCtx {
  return { ...ctx, now: new Date(ctx.now.getTime() + deltaMs) };
}

const PAYER = ("0x" + "ab".repeat(20)) as Address;
const TX = ("0x" + "cd".repeat(32)) as Hex32;

/** 서버 판정을 흉내 낸 결제 증거: 견적을 그대로 가리킨다. */
export function makePaid(errandRef: string, quote: Quote, paidAtMs = TEST_NOW_MS): PaidProof {
  return {
    errandRef,
    txHash: TX,
    logIndex: 0,
    payer: PAYER,
    amountAokrw: quote.amountAokrw,
    quoteHash: quote.quoteHash,
    paidAtMs,
  };
}

export function recomputeHash(serviceId: ServiceId, quote: Quote): Hex32 {
  return computeQuoteHash({ serviceId, offerRef: quote.offerRef, lines: quote.lines, amountAokrw: quote.amountAokrw, expiresAtMs: quote.expiresAtMs });
}
