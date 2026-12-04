import { describe, expect, it } from "vitest";
import { AppError } from "../errors/app-error";
import { AOKRW_PER_WON } from "../money";
import {
  CALL_HOURS_KST,
  DEFAULT_PER_TX_LIMIT_AOKRW,
  DEFAULT_SERVICE_PERIOD_LIMIT_AOKRW,
  DEFAULT_SERVICE_WINDOW_SEC,
  TESTNET,
  deploymentFileName,
  explorer,
  explorerFor,
  findDeployment,
  getChainConfig,
  parseDeployment,
} from "./index";

const HASH = "0x" + "ab".repeat(32);
const ADDR = "0x" + "cd".repeat(20);

describe("체인 설정", () => {
  it("테스트넷 값은 facts.md와 같다", () => {
    const c = getChainConfig("testnet");
    expect(c).toBe(TESTNET);
    expect(c.chainId).toBe(450815);
    expect(c.rpcUrl).toBe("https://rpc-testnet.maroo.io");
    expect(c.explorerBaseUrl).toBe("https://explorer-testnet.maroo.io");
    expect(c.contracts.identityRegistry).toBe("0x8004000000000000000000000000000000000001");
    expect(c.contracts.pclPrecompile).toBe("0x1000000000000000000000000000000000000005");
  });

  it("ERC-8004 평판, 검증 레지스트리 자리는 비어 있다 (Y-16 8)", () => {
    expect(TESTNET.contracts.reputationRegistry).toBeNull();
    expect(TESTNET.contracts.validationRegistry).toBeNull();
  });

  it("탐색기 주소 틀", () => {
    expect(explorer.tx(HASH)).toBe("https://explorer-testnet.maroo.io/tx/" + HASH);
    expect(explorer.address(ADDR)).toBe("https://explorer-testnet.maroo.io/address/" + ADDR);
  });

  it("끝 슬래시가 있어도 겹치지 않고, 모양이 틀리면 던진다", () => {
    const e = explorerFor({ ...TESTNET, explorerBaseUrl: "https://x.example/" });
    expect(e.tx(HASH)).toBe("https://x.example/tx/" + HASH);
    expect(() => e.tx("0x1234")).toThrow();
    expect(() => e.address("not-an-address")).toThrow();
  });
});

describe("기본값", () => {
  it("wallet-and-limits.md 기본값표", () => {
    expect(DEFAULT_PER_TX_LIMIT_AOKRW).toBe(50_000n * AOKRW_PER_WON);
    expect(DEFAULT_SERVICE_WINDOW_SEC).toBe(7 * 24 * 60 * 60);
    expect(DEFAULT_SERVICE_PERIOD_LIMIT_AOKRW["order-mock"]).toBe(100_000n * AOKRW_PER_WON);
    expect(DEFAULT_SERVICE_PERIOD_LIMIT_AOKRW["reservation-mock"]).toBe(150_000n * AOKRW_PER_WON);
    expect(DEFAULT_SERVICE_PERIOD_LIMIT_AOKRW["transport-mock"]).toBe(200_000n * AOKRW_PER_WON);
    expect(CALL_HOURS_KST).toEqual({ startHour: 9, endHour: 21 });
  });
});

describe("배포 파일", () => {
  it("파일 이름 규칙", () => {
    expect(deploymentFileName(TESTNET.chainId, "testnet")).toBe("450815.testnet.json");
  });

  it("읽기: 맞는 파일은 통과, 이름과 안쪽 값이 다르면 던진다", () => {
    const raw = { chainId: TESTNET.chainId, profile: "testnet", contracts: { errandRouter: ADDR }, policyHash: HASH };
    const d = parseDeployment(raw, { chainId: TESTNET.chainId, profile: "testnet" });
    expect(d.contracts.errandRouter).toBe(ADDR);
    expect(() => parseDeployment(raw, { chainId: 1, profile: "testnet" })).toThrow();
    for (const bad of [() => parseDeployment(raw, { chainId: 1, profile: "testnet" }), () => parseDeployment({ ...raw, chainId: "x" }, { chainId: 1, profile: "testnet" })]) {
      try {
        bad();
        expect.unreachable();
      } catch (e) {
        expect(e).toBeInstanceOf(AppError);
        expect((e as AppError).code).toBe("INTERNAL");
      }
    }
    expect(() => parseDeployment({ ...raw, contracts: { errandRouter: "0x12" } }, { chainId: TESTNET.chainId, profile: "testnet" })).toThrow();
  });

  it("peerPay 칸은 없다 (Y-18: 용이끼리는 2차 초안, 1차 컨트랙트는 중고 하나)", () => {
    const raw = { chainId: TESTNET.chainId, profile: "testnet", contracts: { peerPay: ADDR } };
    const d = parseDeployment(raw, { chainId: TESTNET.chainId, profile: "testnet" });
    expect("peerPay" in d.contracts).toBe(false);
  });

  it("테스트넷 배포 파일을 읽는다 (2026-12-04 배포)", () => {
    const d = findDeployment(TESTNET.chainId, "testnet");
    expect(d?.contracts.errandRouter).toBe("0x625C15FD97DeED97d4fe137b04b8bEEE213670Fb");
    expect(d?.contracts.marketEscrow).toBe("0x6CFbb4ff1c21296265A625b71C30C578B06Dd72d");
  });
});

describe("8004 레지스트리 시작 블록", () => {
  it("테스트넷은 레지스트리에 코드가 처음 생긴 블록 (확인: RPC 2026-12-04, 0블록부터 훑지 않는다)", async () => {
    const { TESTNET } = await import("./chain");
    expect(TESTNET.identityRegistryFromBlock).toBe(6372905);
  });
});
