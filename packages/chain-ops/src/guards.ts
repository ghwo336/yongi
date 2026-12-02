import { parseArgs } from "node:util";
import { privateKeyToAccount } from "viem/accounts";
import type { PrivateKeyAccount } from "viem/accounts";
import type { ChainConfig } from "@yongi/shared";

/**
 * 운영 스크립트의 안전 장치 (docs/wiki/ops/secrets.md, CLAUDE.md 절대 규칙 5, 10).
 * - 기본은 보내지 않는 모드(dry-run, check). 보내려면 `--run`과 확인 환경 변수가 둘 다 있어야 한다.
 * - 체인 값(RPC, 체인 ID)은 packages/shared/src/config에서만 온다. `--rpc`는 내 컴퓨터의 로컬 노드(anvil)에만 쓴다.
 * - 운영자 키는 숨김 입력창에서만 받는다 (자기 셸 환경에서 읽으려면 `--key-from-env`를 일부러 준다). 출력하지 않고 파일에 쓰지 않는다.
 */
export class GuardError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GuardError";
  }
}

export type Mode = "dry-run" | "run";

export type CommonFlags = {
  mode: Mode;
  rpc: string | undefined;
  operator: string | undefined;
  keyFromEnv: boolean;
  profile: string | undefined;
  rest: Record<string, string | undefined>;
};

/** 모드 이름: 스크립트마다 보내지 않는 쪽 이름이 다르다 (deploy, sweep은 dry-run, policy는 check). */
export function parseCommonFlags(
  argv: readonly string[],
  opts: { safeFlag: "dry-run" | "check"; extra?: readonly string[] },
): CommonFlags {
  const options: Record<string, { type: "boolean" | "string" }> = {
    [opts.safeFlag]: { type: "boolean" },
    run: { type: "boolean" },
    rpc: { type: "string" },
    operator: { type: "string" },
    "key-from-env": { type: "boolean" },
    profile: { type: "string" },
  };
  for (const name of opts.extra ?? []) options[name] = { type: "string" };
  // `pnpm <스크립트> -- --run` 처럼 앞에 붙은 `--` 하나는 버린다
  const args = argv[0] === "--" ? argv.slice(1) : argv;
  let parsed;
  try {
    parsed = parseArgs({ args: [...args], options, allowPositionals: false, strict: true });
  } catch (error) {
    throw new GuardError("알 수 없는 옵션이다: " + (error instanceof Error ? error.message : String(error)));
  }
  const v = parsed.values;
  if (v[opts.safeFlag] === true && v.run === true) {
    throw new GuardError("--" + opts.safeFlag + "와 --run을 같이 줄 수 없다");
  }
  const rest: Record<string, string | undefined> = {};
  for (const name of opts.extra ?? []) rest[name] = typeof v[name] === "string" ? v[name] : undefined;
  return {
    mode: v.run === true ? "run" : "dry-run",
    rpc: typeof v.rpc === "string" ? v.rpc : undefined,
    operator: typeof v.operator === "string" ? v.operator : undefined,
    keyFromEnv: v["key-from-env"] === true,
    profile: typeof v.profile === "string" ? v.profile : undefined,
    rest,
  };
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);

export function isLoopbackUrl(raw: string): boolean {
  try {
    const url = new URL(raw);
    return (url.protocol === "http:" || url.protocol === "ws:") && LOOPBACK_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

/** RPC 주소: 기본은 config 값. `--rpc`는 로컬 노드(127.0.0.1, localhost)만 받는다. */
export function resolveRpc(rpcFlag: string | undefined, config: ChainConfig): { url: string; local: boolean } {
  if (rpcFlag === undefined) return { url: config.rpcUrl, local: false };
  if (!isLoopbackUrl(rpcFlag)) {
    throw new GuardError("--rpc는 로컬 노드(127.0.0.1, localhost, http)만 받는다. 체인 주소는 packages/shared/src/config에만 둔다");
  }
  return { url: rpcFlag, local: true };
}

/** 확인 환경 변수의 기대 값: `<스크립트>:<체인 ID>:<프로필>`. 직접 쳐야 보낼 수 있다. */
export function confirmationValue(script: string, config: ChainConfig): string {
  return script + ":" + String(config.chainId) + ":" + config.profile;
}

/** `--run`일 때 확인 환경 변수가 정확히 맞는지. 아니면 던지고 아무것도 보내지 않는다. */
export function assertRunConfirmed(script: string, config: ChainConfig, env: Readonly<Record<string, string | undefined>>): void {
  const expected = confirmationValue(script, config);
  if (env.YONGI_CONFIRM_BROADCAST !== expected) {
    throw new GuardError(
      "--run은 실제로 보낸다. 보내려면 환경 변수 YONGI_CONFIRM_BROADCAST=" + expected + " 를 직접 줘야 한다 (지금은 아무것도 보내지 않았다)",
    );
  }
}

const KEY_HEX = /^0x[0-9a-fA-F]{64}$/;

export function accountFromKey(raw: string): PrivateKeyAccount {
  const key = raw.trim();
  const normalized = key.startsWith("0x") ? key : "0x" + key;
  if (!KEY_HEX.test(normalized)) throw new GuardError("키 모양이 맞지 않는다 (값은 출력하지 않는다)");
  return privateKeyToAccount(normalized as `0x${string}`);
}

/** 숨김 입력: 화면에 되돌려 보여 주지 않는다. TTY가 아니면 거절 (파이프로 키를 흘려 넣지 않는다). */
export async function readHiddenLine(prompt: string, input: NodeJS.ReadStream = process.stdin, output: NodeJS.WriteStream = process.stderr): Promise<string> {
  if (!input.isTTY) throw new GuardError("키는 터미널의 숨김 입력으로만 받는다 (TTY가 아니다)");
  output.write(prompt);
  return await new Promise<string>((resolve, reject) => {
    let value = "";
    input.setRawMode(true);
    input.resume();
    input.setEncoding("utf8");
    const onData = (chunk: string): void => {
      for (const ch of chunk) {
        if (ch === "\r" || ch === "\n") {
          cleanup();
          output.write("\n");
          resolve(value);
          return;
        }
        if (ch === "\u0003") {
          cleanup();
          output.write("\n");
          reject(new GuardError("취소했다"));
          return;
        }
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else value += ch;
      }
    };
    const cleanup = (): void => {
      input.off("data", onData);
      input.setRawMode(false);
      input.pause();
    };
    input.on("data", onData);
  });
}

/**
 * 운영자 계정 얻기. 기본은 숨김 입력. `--key-from-env`를 주면 사람이 자기 셸에 둔 YONGI_OPERATOR_KEY를 읽는다.
 * 키는 이 함수 안에서만 다루고 반환하는 것은 계정(주소로 서명 가능한 객체)뿐이다. 출력하지 않는다.
 */
export async function acquireAccount(
  opts: { keyFromEnv: boolean; env: Readonly<Record<string, string | undefined>>; envName: string; prompt: string },
): Promise<PrivateKeyAccount> {
  if (opts.keyFromEnv) {
    const fromEnv = opts.env[opts.envName];
    if (fromEnv === undefined || fromEnv === "") throw new GuardError(opts.envName + " 가 비어 있다 (--key-from-env)");
    return accountFromKey(fromEnv);
  }
  return accountFromKey(await readHiddenLine(opts.prompt));
}

/** 오류 글과 출력에 키 모양이 섞이지 않게 거른다. */
export function redactSecrets(text: string): string {
  return text.replace(/0x[0-9a-fA-F]{64}\b/g, "0x<redacted>");
}
