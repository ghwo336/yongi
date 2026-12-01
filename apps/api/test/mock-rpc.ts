import type { Hex, Transport } from "viem";
import { custom } from "viem";

export type RpcHandler = (params: unknown[]) => unknown;

/** JSON-RPC 되돌림 오류 모양 (eth_call revert: code 3, data = 되돌림 바이트). */
export function revertError(data: Hex): Error {
  return Object.assign(new Error("execution reverted"), { code: 3, data });
}

/**
 * 시험용 viem 전송. 메서드마다 핸들러를 준다. 핸들러가 없는 메서드는 던진다 (실제 네트워크 호출 없음).
 * 핸들러가 Error를 던지면 RPC 오류로 전달된다.
 */
export function mockRpc(handlers: Record<string, RpcHandler>, calls: Array<{ method: string; params: unknown[] }> = []): Transport {
  return custom({
    async request({ method, params }: { method: string; params?: unknown }) {
      const list = Array.isArray(params) ? params : [];
      calls.push({ method, params: list });
      const handler = handlers[method];
      if (handler === undefined) throw new Error("mock RPC에 없는 메서드: " + method);
      return handler(list);
    },
  });
}
