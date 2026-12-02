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
  SecretRedactor,
  redactingIo,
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

});

describe("출력 거르개 (메모리의 실제 키와 글자가 같은 것만)", () => {
  const key = "0x" + "ab12".repeat(16);
  const txHash = "0x" + "cd34".repeat(16); // 거래 해시나 서비스 id처럼 키가 아닌 32바이트 값
  const policyHash = "0x" + "ef56".repeat(16);

  it("키는 0x가 있든 없든 대소문자와 상관없이 가리고, 다른 32바이트 값은 그대로 둔다", () => {
    const r = new SecretRedactor();
    r.add(key);
    const text = [key, key.slice(2), key.toUpperCase().replace("0X", "0x"), key.slice(2).toUpperCase(), "거래 " + txHash, "정책 " + policyHash].join(" | ");
    const out = r.redact(text);
    expect(out).not.toContain(key.slice(2));
    expect(out.toLowerCase()).not.toContain(key.slice(2).toLowerCase());
    expect(out).toContain(txHash);
    expect(out).toContain(policyHash);
  });

  it("등록하지 않은 값은 가리지 않는다 (아무 32바이트 값이나 지우지 않는다)", () => {
    expect(new SecretRedactor().redact("거래 " + txHash)).toBe("거래 " + txHash);
  });

  it("기대 밖 모양으로 입력된 비밀도 등록하면 가린다", () => {
    const r = new SecretRedactor();
    r.add("not-a-key-but-secret.value");
    expect(r.redact("x not-a-key-but-secret.value y")).toBe("x <redacted> y");
  });

  it("redactingIo는 out과 err 둘 다 거치고, 받는 쪽(raw)에는 거른 글만 간다", () => {
    const r = new SecretRedactor();
    r.add(key);
    const rawOut: string[] = [];
    const rawErr: string[] = [];
    const io = redactingIo({ out: (l: string) => rawOut.push(l), err: (l: string) => rawErr.push(l) }, r);
    io.out("키 " + key + " 거래 " + txHash);
    io.err("오류 " + key.slice(2));
    expect(rawOut.join("")).not.toContain(key.slice(2));
    expect(rawOut.join("")).toContain(txHash);
    expect(rawErr.join("")).not.toContain(key.slice(2));
  });
});
