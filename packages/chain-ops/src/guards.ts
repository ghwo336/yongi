import { createInterface } from "node:readline";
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
  /** 여러 번 줄 수 있는 옵션 (예: --service-payee) */
  many: Record<string, string[]>;
  /** 값 없는 추가 옵션 (예: --resume) */
  bools: Record<string, boolean>;
};

/** 모드 이름: 스크립트마다 보내지 않는 쪽 이름이 다르다 (deploy, sweep은 dry-run, policy는 check). */
export function parseCommonFlags(
  argv: readonly string[],
  opts: { safeFlag: "dry-run" | "check"; extra?: readonly string[]; multi?: readonly string[]; bool?: readonly string[] },
): CommonFlags {
  const options: Record<string, { type: "boolean" | "string"; multiple?: boolean }> = {
    [opts.safeFlag]: { type: "boolean" },
    run: { type: "boolean" },
    rpc: { type: "string" },
    operator: { type: "string" },
    "key-from-env": { type: "boolean" },
    profile: { type: "string" },
  };
  for (const name of opts.extra ?? []) options[name] = { type: "string" };
  for (const name of opts.multi ?? []) options[name] = { type: "string", multiple: true };
  for (const name of opts.bool ?? []) options[name] = { type: "boolean" };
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
  const bools: Record<string, boolean> = {};
  for (const name of opts.bool ?? []) bools[name] = v[name] === true;
  const many: Record<string, string[]> = {};
  for (const name of opts.multi ?? []) {
    const raw = v[name];
    many[name] = Array.isArray(raw) ? raw.filter((x): x is string => typeof x === "string") : [];
  }
  return {
    mode: v.run === true ? "run" : "dry-run",
    rpc: typeof v.rpc === "string" ? v.rpc : undefined,
    operator: typeof v.operator === "string" ? v.operator : undefined,
    keyFromEnv: v["key-from-env"] === true,
    profile: typeof v.profile === "string" ? v.profile : undefined,
    rest,
    many,
    bools,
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

export type SignalSource = {
  once(signal: NodeJS.Signals, listener: () => void): unknown;
  off(signal: NodeJS.Signals, listener: () => void): unknown;
};
const STOP_SIGNALS: readonly NodeJS.Signals[] = ["SIGTERM", "SIGINT", "SIGHUP"];

/**
 * 숨김 입력: 화면에 되돌려 보여 주지 않는다. TTY가 아니면 거절 (파이프로 키를 흘려 넣지 않는다).
 * 입력이 끝나거나(EOF, Ctrl-D) Ctrl-C가 오거나 SIGTERM, SIGINT, SIGHUP이 오면 터미널 모드를 되돌리고 깨끗하게 거절한다.
 */
export async function readHiddenLine(
  prompt: string,
  input: NodeJS.ReadStream = process.stdin,
  output: NodeJS.WriteStream = process.stderr,
  signals: SignalSource = process,
): Promise<string> {
  if (!input.isTTY) throw new GuardError("키는 터미널의 숨김 입력으로만 받는다 (TTY가 아니다)");
  output.write(prompt);
  return await new Promise<string>((resolve, reject) => {
    let value = "";
    let finished = false;
    const wasRaw = input.isRaw === true;
    const finish = (result: { ok: true; value: string } | { ok: false; reason: string }): void => {
      if (finished) return;
      finished = true;
      input.off("data", onData);
      input.off("end", onEnd);
      input.off("close", onEnd);
      input.off("error", onEnd);
      for (const sig of STOP_SIGNALS) signals.off(sig, onSignal);
      try {
        input.setRawMode(wasRaw);
      } finally {
        input.pause();
      }
      output.write("\n");
      if (result.ok) resolve(result.value);
      else reject(new GuardError(result.reason));
    };
    const onEnd = (): void => finish({ ok: false, reason: "키 입력이 끝났다 (EOF). 아무것도 보내지 않았다" });
    const onSignal = (): void => finish({ ok: false, reason: "신호를 받아 멈췄다. 터미널 모드를 되돌렸다. 아무것도 보내지 않았다" });
    const onData = (chunk: string | Buffer): void => {
      for (const ch of String(chunk)) {
        if (ch === "\r" || ch === "\n") return finish({ ok: true, value });
        if (ch === "\u0003") return finish({ ok: false, reason: "취소했다" });
        if (ch === "\u0004") return finish({ ok: false, reason: "키 입력이 끝났다 (Ctrl-D). 아무것도 보내지 않았다" });
        if (ch === "\u007f" || ch === "\b") value = value.slice(0, -1);
        else value += ch;
      }
    };
    for (const sig of STOP_SIGNALS) signals.once(sig, onSignal);
    input.on("end", onEnd);
    input.on("close", onEnd);
    input.on("error", onEnd);
    input.on("data", onData);
    try {
      input.setRawMode(true);
      input.resume();
      input.setEncoding("utf8");
    } catch (error) {
      finish({ ok: false, reason: "터미널을 숨김 입력 모드로 바꾸지 못했다: " + (error instanceof Error ? error.message : String(error)) });
    }
  });
}

/** 눈에 보이는 한 줄 입력 (yes 확인용). TTY가 아니면 거절한다. */
export async function readVisibleLine(
  question: string,
  input: NodeJS.ReadStream = process.stdin,
  output: NodeJS.WriteStream = process.stderr,
): Promise<string> {
  if (!input.isTTY) throw new GuardError("확인은 터미널에서 직접 입력해야 한다 (TTY가 아니다)");
  output.write(question);
  return await new Promise<string>((resolve, reject) => {
    const rl = createInterface({ input, terminal: false });
    rl.once("line", (line) => {
      // resolve 먼저: rl.close()가 close 이벤트를 바로 내서 아래 reject가 먼저 이기면 안 된다
      resolve(line);
      rl.close();
    });
    rl.once("close", () => reject(new GuardError("입력이 끝났다 (EOF). 아무것도 보내지 않았다")));
  });
}

/** CLI가 사람에게 묻는 두 가지. 시험은 이 모양을 대신 넣는다. */
export type Prompts = {
  readKey(prompt: string): Promise<string>;
  ask(question: string): Promise<string>;
};

export function ttyPrompts(input: NodeJS.ReadStream = process.stdin, output: NodeJS.WriteStream = process.stderr): Prompts {
  return { readKey: (p) => readHiddenLine(p, input, output), ask: (q) => readVisibleLine(q, input, output) };
}

/**
 * 키 출처: `--key-from-env`는 로컬 노드(--rpc 127.0.0.1)와 같이 쓸 때만 (시험, anvil).
 * 실제 체인에서는 숨김 입력창만 받는다. 운영자 키를 환경 변수에 두지 않는다 (docs/wiki/ops/secrets.md).
 */
export function assertKeySourceAllowed(keyFromEnv: boolean, localRpc: boolean): void {
  if (keyFromEnv && !localRpc) {
    throw new GuardError("--key-from-env는 로컬 노드(--rpc http://127.0.0.1:...)에서만 쓴다. 실제 체인에서는 키를 숨김 입력창으로만 받는다");
  }
}

/**
 * 운영자 계정 얻기. 기본은 숨김 입력. `--key-from-env`를 주면 사람이 자기 셸에 둔 YONGI_OPERATOR_KEY를 읽는다.
 * 키는 이 함수 안에서만 다루고 반환하는 것은 계정(주소로 서명 가능한 객체)뿐이다. 출력하지 않는다.
 */
export async function acquireAccount(
  opts: {
    keyFromEnv: boolean;
    env: Readonly<Record<string, string | undefined>>;
    envName: string;
    prompt: string;
    redactor: SecretRedactor;
    localRpc: boolean;
    prompts: Prompts;
  },
): Promise<PrivateKeyAccount> {
  assertKeySourceAllowed(opts.keyFromEnv, opts.localRpc);
  if (opts.keyFromEnv) {
    const fromEnv = opts.env[opts.envName];
    if (fromEnv === undefined || fromEnv === "") throw new GuardError(opts.envName + " 가 비어 있다 (--key-from-env)");
    opts.redactor.add(fromEnv);
    return accountFromKey(fromEnv);
  }
  const typed = await opts.prompts.readKey(opts.prompt);
  opts.redactor.add(typed);
  return accountFromKey(typed);
}

/**
 * 출력 거르개: 메모리에 들고 있는 실제 비밀 값과 글자가 같은 것만 가린다 (0x 있든 없든, 대소문자 무관).
 * 거래 해시, 정책 해시, 서비스 id 같은 32바이트 값은 비밀이 아니라 그대로 보여 준다.
 */
export class SecretRedactor {
  private readonly bodies = new Set<string>();

  /** 비밀 값 하나를 등록한다. 0x는 떼고 본문만 기억한다. 너무 짧은 값은 글 전체를 망가뜨리므로 무시한다. */
  add(secret: string): void {
    const trimmed = secret.trim();
    const body = (trimmed.startsWith("0x") || trimmed.startsWith("0X") ? trimmed.slice(2) : trimmed).toLowerCase();
    if (body.length >= 8) this.bodies.add(body);
  }

  redact(text: string): string {
    let out = text;
    for (const body of this.bodies) {
      out = out.replace(new RegExp(body.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi"), "<redacted>");
    }
    return out;
  }
}

/** 출력 줄마다 거르개를 거치게 하는 Io. 거르개는 키를 받는 즉시 등록해야 한다. */
export function redactingIo<T extends { out(line: string): void; err(line: string): void }>(io: T, redactor: SecretRedactor): T {
  return { ...io, out: (line: string) => io.out(redactor.redact(line)), err: (line: string) => io.err(redactor.redact(line)) };
}

/** 배포와 회수는 테스트넷 프로필에서만 돈다 (메인넷 프로필이 생겨도 이 스크립트로는 못 돌린다). */
export function assertTestnetOnly(config: ChainConfig, script: string): void {
  if (config.profile !== "testnet") throw new GuardError(script + " 는 테스트넷 프로필에서만 돈다 (지금 " + config.profile + ")");
}

/**
 * 첫 거래를 보내기 전에 계획을 보여 주고 사람이 yes를 직접 쳐야 넘어간다 (--key-from-env여도 같다).
 * 건너뛰는 시험용 플래그는 로컬 노드(--rpc 127.0.0.1)에서만 받는다.
 */
export async function confirmYes(opts: { prompts: Prompts; skipForLocalTest: boolean; localRpc: boolean }): Promise<void> {
  if (opts.skipForLocalTest) {
    if (!opts.localRpc) throw new GuardError("--skip-confirm-local-test 는 로컬 노드(--rpc 127.0.0.1)에서만 쓴다");
    return;
  }
  const answer = await opts.prompts.ask("위 계획대로 실제로 보낸다. 계속하려면 yes 를 직접 입력: ");
  if (answer.trim() !== "yes") throw new GuardError("yes가 아니라서 멈췄다. 아무것도 보내지 않았다");
}
