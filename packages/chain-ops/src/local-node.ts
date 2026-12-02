import type { Address, PublicClient } from "viem";

/** 로컬 노드(anvil)에서만 쓰는 시뮬레이션: 운영자를 가장해 실제로 돌려 보고 되돌린다. 키가 필요 없다. */
export async function withLocalSnapshot<T>(client: PublicClient, impersonate: Address, fn: () => Promise<T>): Promise<T> {
  const rpc = (method: string, params: unknown[]): Promise<unknown> =>
    (client as unknown as { request(a: { method: string; params: unknown[] }): Promise<unknown> }).request({ method, params });
  const snapshot = (await rpc("evm_snapshot", [])) as string;
  await rpc("anvil_impersonateAccount", [impersonate]);
  try {
    return await fn();
  } finally {
    await rpc("anvil_stopImpersonatingAccount", [impersonate]);
    await rpc("evm_revert", [snapshot]);
  }
}
