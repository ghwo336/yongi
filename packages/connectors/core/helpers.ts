import { AOKRW_PER_WON, MockSwitchesSchema, onchainServiceId } from "@yongi/shared";
import type { z } from "zod";
import type { MockServiceId, MockSwitches, ServiceId } from "@yongi/shared";
import { ConnectorError } from "./errors";
import type { Candidate, ConnectorCtx, ExternalText, MockPort } from "./types";

export const ext = (source: ServiceId, text: string): ExternalText => ({ source, text });

/** 호출 전 검사: 중단 신호. 외부 호출이 없는 목도 같은 규칙을 지킨다 (interface.md MUST: 시간 제한과 중단 신호). */
export function guard(ctx: ConnectorCtx): void {
  if (ctx.signal.aborted) throw new ConnectorError("UNAVAILABLE", "요청이 중단되었다");
}

export function requireMock(ctx: ConnectorCtx): MockPort {
  if (!ctx.mock) throw new ConnectorError("UNAVAILABLE", "목 연결은 ctx.mock(서버 mocks 포트)이 있어야 쓴다");
  return ctx.mock;
}

/** 스위치를 읽고 zod로 확인한다. 꺼져 있어도 던지지 않는다 (진행 조회, 취소는 꺼짐과 상관없이 돈다). */
export async function peekSwitches(ctx: ConnectorCtx, serviceId: MockServiceId): Promise<MockSwitches> {
  guard(ctx);
  return MockSwitchesSchema.parse(await requireMock(ctx).switches(serviceId));
}

/** 스위치를 읽고, 꺼져 있으면 UNAVAILABLE (서비스 꺼짐 스위치). */
export async function loadSwitches(ctx: ConnectorCtx, serviceId: MockServiceId): Promise<MockSwitches> {
  const sw = await peekSwitches(ctx, serviceId);
  if (!sw.enabled) throw new ConnectorError("UNAVAILABLE", serviceId + "가 꺼져 있다");
  return sw;
}

/** 목 상태를 읽어 zod로 확인한다. 없으면 null. 저장소 값은 외부 입력이라 믿지 않는다. */
export async function loadState<T>(
  ctx: ConnectorCtx,
  serviceId: MockServiceId,
  errandRef: string,
  schema: z.ZodType<T>,
): Promise<T | null> {
  const raw = await requireMock(ctx).state.get(serviceId, errandRef);
  if (raw === null || raw === undefined) return null;
  return schema.parse(raw);
}

/** 같은 씨앗이면 언제나 같은 0 이상 1 미만 값. 스위치의 확률(거절, 매진)을 결정적으로 적용한다. */
export function roll(seed: string): number {
  const hex = onchainServiceId(seed).slice(2, 10);
  return parseInt(hex, 16) / 0x100000000;
}

export function hashHex(seed: string, length: number): string {
  return onchainServiceId(seed).slice(2, 2 + length);
}

export function includesText(haystack: string, needle: string): boolean {
  return haystack.toLowerCase().includes(needle.trim().toLowerCase());
}

export function applyLimit(items: Candidate[], limit: number | undefined): Candidate[] {
  return items.slice(0, limit ?? 3);
}

/** 가격 바뀜 스위치: 단가에 10%를 더하고 원 아래는 버린다 (표시와 결제가 같은 원 단위). 목 데모 값이다. */
export function bumpedUnit(unitAokrw: bigint): bigint {
  return ((unitAokrw + unitAokrw / 10n) / AOKRW_PER_WON) * AOKRW_PER_WON;
}

/** 외부(포트, 저장소)에서 온 어떤 실패도 ConnectorError로 바꾼다 (errors.md: 연결은 ConnectorError만 던진다). */
export async function asConnectorError<T>(fn: () => Promise<T>, message: string): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ConnectorError) throw e;
    throw new ConnectorError("UNAVAILABLE", message);
  }
}
