import { describe, expect, it } from "vitest";
import { TESTNET } from "@yongi/shared";
import {
  GuardError,
  accountFromKey,
  assertRunConfirmed,
  confirmationValue,
  isLoopbackUrl,
  parseCommonFlags,
  readHiddenLine,
  redactSecrets,
  resolveRpc,
} from "./guards";

describe("parseCommonFlags", () => {
  it("아무것도 안 주면 보내지 않는 모드다", () => {
    expect(parseCommonFlags([], { safeFlag: "dry-run" }).mode).toBe("dry-run");
    expect(parseCommonFlags(["--dry-run"], { safeFlag: "dry-run" }).mode).toBe("dry-run");
    expect(parseCommonFlags([], { safeFlag: "check" }).mode).toBe("dry-run");
  });

  it("--run은 run 모드, 안전 플래그와는 같이 못 준다", () => {
    expect(parseCommonFlags(["--run"], { safeFlag: "dry-run" }).mode).toBe("run");
    expect(() => parseCommonFlags(["--run", "--dry-run"], { safeFlag: "dry-run" })).toThrow(GuardError);
    expect(() => parseCommonFlags(["--run", "--check"], { safeFlag: "check" })).toThrow(GuardError);
  });

  it("앞에 붙은 -- 하나는 버린다 (pnpm 스크립트 뒤)", () => {
    expect(parseCommonFlags(["--", "--run"], { safeFlag: "dry-run" }).mode).toBe("run");
    expect(parseCommonFlags(["--"], { safeFlag: "dry-run" }).mode).toBe("dry-run");
  });

  it("모르는 옵션은 거절한다 (오타로 보내는 일이 없게)", () => {
    expect(() => parseCommonFlags(["--rn"], { safeFlag: "dry-run" })).toThrow(GuardError);
    expect(() => parseCommonFlags(["--check"], { safeFlag: "dry-run" })).toThrow(GuardError);
  });

  it("추가 옵션 값을 받는다", () => {
    const f = parseCommonFlags(["--to", "x", "--rpc", "http://127.0.0.1:1"], { safeFlag: "dry-run", extra: ["to"] });
    expect(f.rest.to).toBe("x");
    expect(f.rpc).toBe("http://127.0.0.1:1");
  });
});

describe("RPC 주소", () => {
  it("기본은 config 값이다", () => {
    expect(resolveRpc(undefined, TESTNET)).toEqual({ url: TESTNET.rpcUrl, local: false });
  });

  it("--rpc는 로컬 노드만 받는다", () => {
    expect(resolveRpc("http://127.0.0.1:8545", TESTNET)).toEqual({ url: "http://127.0.0.1:8545", local: true });
    expect(resolveRpc("http://localhost:8545", TESTNET).local).toBe(true);
    for (const bad of ["https://example.com", "http://10.0.0.5:8545", "http://127.0.0.1.evil.com", "https://127.0.0.1:8545", "ftp://localhost", "nope"]) {
      expect(() => resolveRpc(bad, TESTNET), bad).toThrow(GuardError);
    }
    expect(isLoopbackUrl("http://[::1]:8545")).toBe(true);
  });
});

describe("--run 확인", () => {
  const expected = confirmationValue("deploy", TESTNET);

  it("기대 값은 스크립트와 체인 ID와 프로필이다", () => {
    expect(expected).toBe("deploy:" + String(TESTNET.chainId) + ":" + TESTNET.profile);
  });

  it("환경 변수가 없거나 다르면 거절한다", () => {
    expect(() => assertRunConfirmed("deploy", TESTNET, {})).toThrow(/YONGI_CONFIRM_BROADCAST/);
    expect(() => assertRunConfirmed("deploy", TESTNET, { YONGI_CONFIRM_BROADCAST: "yes" })).toThrow(GuardError);
    expect(() => assertRunConfirmed("deploy", TESTNET, { YONGI_CONFIRM_BROADCAST: confirmationValue("sweep", TESTNET) })).toThrow(GuardError);
    expect(() => assertRunConfirmed("deploy", TESTNET, { YONGI_CONFIRM_BROADCAST: expected })).not.toThrow();
  });
});

describe("키", () => {
  it("TTY가 아니면 숨김 입력을 거절한다 (파이프로 키를 받지 않는다)", async () => {
    const fakeInput = { isTTY: false } as unknown as NodeJS.ReadStream;
    await expect(readHiddenLine("key: ", fakeInput)).rejects.toThrow(/TTY/);
  });

  it("틀린 모양의 키는 값을 말하지 않고 거절한다", () => {
    const bad = "0x1234";
    try {
      accountFromKey(bad);
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(GuardError);
      expect(String((error as Error).message)).not.toContain(bad);
    }
  });

  it("출력 거르개가 키 모양을 가린다", () => {
    const fake = "0x" + "ab".repeat(32);
    expect(redactSecrets("key " + fake + " end")).toBe("key 0x<redacted> end");
  });
});
