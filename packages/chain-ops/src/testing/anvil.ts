import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import type { ChainConfig } from "@yongi/shared";
import { loadArtifact } from "../artifacts";

/** 시험 전용: 로컬 anvil을 띄우고 PID로 멈춘다 (패턴으로 죽이지 않는다). */
export type LocalAnvil = { url: string; pid: number; stop(): Promise<void> };

async function freePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address !== null ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

export async function rpcCall(url: string, method: string, params: unknown[] = []): Promise<unknown> {
  const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const json = (await response.json()) as { result?: unknown; error?: { message: string } };
  if (json.error !== undefined) throw new Error(method + ": " + json.error.message);
  return json.result;
}

export async function startAnvil(chainId: number): Promise<LocalAnvil> {
  const port = await freePort();
  const child: ChildProcess = spawn("anvil", ["--host", "127.0.0.1", "--port", String(port), "--chain-id", String(chainId), "--silent"], { stdio: "ignore" });
  const pid = child.pid;
  if (pid === undefined) throw new Error("anvil을 띄우지 못했다 (설치돼 있나)");
  const url = "http://127.0.0.1:" + String(port);
  const exited = new Promise<void>((resolve) => child.once("exit", () => resolve()));
  const deadline = Date.now() + 15_000;
  for (;;) {
    try {
      await rpcCall(url, "eth_chainId");
      break;
    } catch {
      if (Date.now() > deadline) {
        child.kill("SIGTERM");
        throw new Error("anvil이 15초 안에 뜨지 않았다");
      }
      await new Promise((r) => setTimeout(r, 100));
    }
  }
  return {
    url,
    pid,
    async stop() {
      child.kill("SIGTERM");
      await exited;
    },
  };
}

/** 로컬 노드에 마루 프리컴파일 흉내(MockPcl)와 8004 레지스트리 코드를 심고, 운영자에게 가스 잔액을 준다. */
export async function prepareLocalChain(url: string, config: ChainConfig, fund: string[]): Promise<void> {
  const pcl = loadArtifact("MockPcl");
  const registry = loadArtifact("MockIdentityRegistry");
  await rpcCall(url, "anvil_setCode", [config.contracts.pclPrecompile, pcl.deployedBytecode]);
  await rpcCall(url, "anvil_setCode", [config.contracts.identityRegistry, registry.deployedBytecode]);
  for (const address of fund) await rpcCall(url, "anvil_setBalance", [address, "0x" + (10n ** 24n).toString(16)]);
}
