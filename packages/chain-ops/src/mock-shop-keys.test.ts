import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import type { Hex } from "viem";
import { MockServiceId } from "@yongi/shared";
import { GuardError, SecretRedactor } from "./guards";
import { readMockShopKeys } from "./mock-shop-keys";

const dir = mkdtempSync(join(tmpdir(), "chain-ops-env-"));
let n = 0;
function envWith(content: string, mode = 0o600): string {
  n += 1;
  const file = join(dir, ".env" + String(n));
  writeFileSync(file, content);
  chmodSync(file, mode);
  return file;
}
const keys = (): Record<string, Hex> => Object.fromEntries(MockServiceId.options.map((id) => [id, generatePrivateKey()]));

describe("MOCK_SHOP_KEYS 읽기 (Y-21: 사람의 apps/api/.env 한 곳)", () => {
  it("작은따옴표, 큰따옴표(이스케이프), export, 따옴표 없는 JSON을 읽고 키를 거르개에 등록한다", () => {
    const k = keys();
    const json = JSON.stringify(k);
    const forms = [
      "A=1\nMOCK_SHOP_KEYS='" + json + "'\n",
      "MOCK_SHOP_KEYS=" + JSON.stringify(json) + "\n",
      "export MOCK_SHOP_KEYS=" + json + "\n",
      "MOCK_SHOP_KEYS = " + json + "\r\n",
    ];
    for (const form of forms) {
      const r = new SecretRedactor();
      const got = readMockShopKeys(envWith(form), r);
      expect(got.map((g) => g.id)).toEqual([...MockServiceId.options]);
      for (const g of got) expect(g.account.address).toBe(privateKeyToAccount(k[g.id] as Hex).address);
      for (const key of Object.values(k)) expect(r.redact(key.slice(2))).not.toContain(key.slice(2));
    }
  });

  it("느슨한 파일 모드는 거절한다", () => {
    for (const mode of [0o644, 0o640, 0o604, 0o660]) {
      expect(() => readMockShopKeys(envWith("MOCK_SHOP_KEYS='" + JSON.stringify(keys()) + "'\n", mode), new SecretRedactor())).toThrow(/0600/);
    }
  });

  it("파일이 없거나, 줄이 없거나 둘이거나, 비었거나, 모양이 틀리면 값을 말하지 않고 거절한다", () => {
    const k = keys();
    const secret = Object.values(k)[0] as string;
    const bad: Array<[string, RegExp]> = [
      ["OTHER=1\n", /줄이 없다/],
      ["MOCK_SHOP_KEYS=\n", /비어/],
      ["MOCK_SHOP_KEYS='" + JSON.stringify(k) + "'\nMOCK_SHOP_KEYS='" + JSON.stringify(k) + "'\n", /둘 이상/],
      ["MOCK_SHOP_KEYS='not json'\n", /모양/],
      ["MOCK_SHOP_KEYS='" + JSON.stringify({ ...k, "order-mock": secret.slice(0, 20) }) + "'\n", /모양/],
      ["MOCK_SHOP_KEYS='" + JSON.stringify({ ...k, "evil-mock": secret }) + "'\n", /모르는 서비스 id/],
      ["MOCK_SHOP_KEYS='" + JSON.stringify({ "order-mock": secret }) + "'\n", /가 없다/],
    ];
    for (const [content, re] of bad) {
      try {
        readMockShopKeys(envWith(content), new SecretRedactor());
        expect.unreachable();
      } catch (error) {
        expect(error).toBeInstanceOf(GuardError);
        expect((error as Error).message).toMatch(re);
        expect((error as Error).message).not.toContain(secret.slice(2));
      }
    }
    expect(() => readMockShopKeys(join(dir, "nope"), new SecretRedactor())).toThrow(/없다/);
  });
});
