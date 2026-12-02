import { readFileSync, statSync } from "node:fs";
import { privateKeyToAccount } from "viem/accounts";
import type { PrivateKeyAccount } from "viem/accounts";
import { MockServiceId } from "@yongi/shared";
import { GuardError } from "./guards";
import type { SecretRedactor } from "./guards";

/**
 * 목 서비스 정산 키 파일 (seed/.keys/services.json, 0600, git 제외). 모양: {"order-mock": "0x키", ...} (mock-services.md).
 * 이 모듈은 키에서 계정을 만들 뿐 키를 출력하거나 다른 곳에 쓰지 않는다. 호출하는 쪽은 주소만 내보낸다.
 */
const KEY_HEX = /^0x[0-9a-fA-F]{64}$/;

export type MockServiceAccount = { id: MockServiceId; account: PrivateKeyAccount };

export function readServicesFile(path: string, redactor: SecretRedactor): MockServiceAccount[] {
  let mode: number;
  try {
    mode = statSync(path).mode;
  } catch {
    throw new GuardError("목 서비스 키 파일이 없다: " + path);
  }
  if ((mode & 0o077) !== 0) throw new GuardError("목 서비스 키 파일은 0600이어야 한다 (다른 사용자가 읽을 수 있다): " + path);
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, "utf8"));
  } catch {
    throw new GuardError("목 서비스 키 파일이 JSON이 아니다 (내용은 말하지 않는다)");
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new GuardError("목 서비스 키 파일 모양이 {서비스 id: 0x 키 64자리}가 아니다 (값은 말하지 않는다)");
  }
  const data = parsed as Record<string, unknown>;
  for (const value of Object.values(data)) {
    if (typeof value === "string") redactor.add(value);
    if (typeof value !== "string" || !KEY_HEX.test(value)) {
      throw new GuardError("목 서비스 키 파일 모양이 {서비스 id: 0x 키 64자리}가 아니다 (값은 말하지 않는다)");
    }
  }
  const out: MockServiceAccount[] = [];
  for (const id of MockServiceId.options) {
    const key = data[id];
    if (typeof key !== "string") throw new GuardError("목 서비스 키 파일에 " + id + " 가 없다");
    out.push({ id, account: privateKeyToAccount(key as `0x${string}`) });
  }
  for (const extra of Object.keys(data)) {
    if (!(MockServiceId.options as readonly string[]).includes(extra)) throw new GuardError("목 서비스 키 파일에 모르는 서비스 id가 있다: " + extra);
  }
  return out;
}
