import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { privateKeyToAccount } from "viem/accounts";
import type { PrivateKeyAccount } from "viem/accounts";
import { MockServiceId } from "@yongi/shared";
import { repoRoot } from "./artifacts";
import { GuardError } from "./guards";
import type { SecretRedactor } from "./guards";

/**
 * 목 가게 정산 키는 한 곳에만 있다: 사람 컴퓨터의 apps/api/.env 의 MOCK_SHOP_KEYS (Y-21).
 * 형식은 JSON {"order-mock":"0x키", ...}. 이 모듈은 사람이 회수 스크립트를 돌릴 때만 부르고,
 * 키를 메모리에서 계정으로 바꿀 뿐 출력하지 않고 어디에도 쓰지 않는다. 오류 글에도 값을 넣지 않는다.
 */
const KEY_HEX = /^0x[0-9a-fA-F]{64}$/;
const SHAPE_ERROR = "MOCK_SHOP_KEYS 모양이 {서비스 id: 0x 키 64자리} JSON이 아니다 (값은 말하지 않는다)";

export type MockServiceAccount = { id: MockServiceId; account: PrivateKeyAccount };

export function defaultEnvFile(root: string = repoRoot()): string {
  return join(root, "apps", "api", ".env");
}

/** .env 한 줄의 값: 앞뒤 공백과 한 겹의 따옴표를 벗긴다. */
function unquote(raw: string): string {
  const value = raw.trim();
  if (value.length >= 2 && value.startsWith("'") && value.endsWith("'")) return value.slice(1, -1);
  if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) {
    try {
      const parsed: unknown = JSON.parse(value);
      if (typeof parsed === "string") return parsed;
    } catch {
      /* 따옴표 안의 JSON 그대로 */
    }
    return value.slice(1, -1);
  }
  return value;
}

export function readMockShopKeys(envPath: string, redactor: SecretRedactor): MockServiceAccount[] {
  let mode: number;
  try {
    const st = statSync(envPath);
    if (!st.isFile()) throw new Error("not a file");
    mode = st.mode;
  } catch {
    throw new GuardError("env 파일이 없다: " + envPath + " (--env-file 로 apps/api/.env 위치를 준다)");
  }
  if ((mode & 0o077) !== 0) throw new GuardError("env 파일은 0600이어야 한다 (다른 사용자가 읽을 수 있다, chmod 600): " + envPath);
  const lines = readFileSync(envPath, "utf8").split(/\r?\n/);
  const found: string[] = [];
  for (const line of lines) {
    const m = /^\s*(?:export\s+)?MOCK_SHOP_KEYS\s*=(.*)$/.exec(line);
    if (m !== null) found.push(m[1] ?? "");
  }
  if (found.length === 0) throw new GuardError("env 파일에 MOCK_SHOP_KEYS 줄이 없다");
  if (found.length > 1) throw new GuardError("env 파일에 MOCK_SHOP_KEYS 줄이 둘 이상이다");
  const value = unquote(found[0] ?? "");
  if (value === "") throw new GuardError("MOCK_SHOP_KEYS 가 비어 있다");
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new GuardError(SHAPE_ERROR);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new GuardError(SHAPE_ERROR);
  const data = parsed as Record<string, unknown>;
  for (const entry of Object.values(data)) if (typeof entry === "string") redactor.add(entry);
  for (const entry of Object.values(data)) if (typeof entry !== "string" || !KEY_HEX.test(entry)) throw new GuardError(SHAPE_ERROR);
  const known = MockServiceId.options as readonly string[];
  for (const extra of Object.keys(data)) if (!known.includes(extra)) throw new GuardError("MOCK_SHOP_KEYS 에 모르는 서비스 id가 있다: " + extra);
  const out: MockServiceAccount[] = [];
  for (const id of MockServiceId.options) {
    const key = data[id];
    if (typeof key !== "string") throw new GuardError("MOCK_SHOP_KEYS 에 " + id + " 가 없다");
    out.push({ id, account: privateKeyToAccount(key as `0x${string}`) });
  }
  return out;
}
