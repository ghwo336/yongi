import { describe, expect, it } from "vitest";
import { Test } from "@nestjs/testing";
import { CommonModule } from "../../common/common.module";
import type { Clock } from "../../common/clock";
import { testConfig } from "../../../test/config";
import { configModule } from "../../../test/harness";
import { POUCHI_MOCK_LOGIN_PREFIX, POUCHI_MOCK_RESULT_PREFIX } from "@yongi/shared";
import { MOCK_LOGIN_PREFIX, MOCK_RESULT_PREFIX, MockPouchiAdapter } from "./mock-pouchi.adapter";
import { pouchiContract } from "../../../test/pouchi-contract";
import type { AppConfig } from "../../config/config";
import { PouchiModule } from "./pouchi.module";
import { SdkPouchiAdapter } from "./sdk-pouchi.adapter";
import { POUCHI_PORT } from "./pouchi.port";

function setup(): { port: MockPouchiAdapter; clock: { now: number } & Clock } {
  const clock = { now: 1_700_000_000_000, nowMs() { return this.now; } };
  return { port: new MockPouchiAdapter(clock), clock };
}

describe("서버 목과 앱 목이 같은 글 모양을 쓴다", () => {
  it("접두사가 shared 값과 같고, 앱 목이 만드는 로그인 결과(mock-login:dev-1)를 받는다", async () => {
    expect(MOCK_LOGIN_PREFIX).toBe(POUCHI_MOCK_LOGIN_PREFIX);
    expect(MOCK_RESULT_PREFIX).toBe(POUCHI_MOCK_RESULT_PREFIX);
    const { port } = setup();
    await expect(port.verifyLogin({ kind: "session_handle", value: POUCHI_MOCK_LOGIN_PREFIX + "dev-1" })).resolves.toMatchObject({ walletAddress: expect.stringMatching(/^0x/) });
  });
});

describe("PouchiPort 계약 (mock 구현)", () => {
  pouchiContract(() => {
    const { port, clock } = setup();
    return {
      port,
      clock,
      loginValue: (name) => MOCK_LOGIN_PREFIX + name,
      oneTimeLogin: false,
      emptyLoginValue: MOCK_LOGIN_PREFIX,
      approve: (id, hash) => port.approve(id, hash),
      reject: (id) => port.reject(id),
      resultHandleFor: (id) => port.resultHandleFor(id),
    };
  });
});

describe("POUCHI_ADAPTER 고르기", () => {
  async function build(pouchi: AppConfig["pouchi"]) {
    return Test.createTestingModule({
      imports: [configModule(testConfig({ pouchi })), CommonModule, PouchiModule],
    }).compile();
  }
  const REAL: AppConfig["pouchi"] = {
    adapter: "beta8",
    tenantId: "tenant-x",
    appKey: "fake-app-key-for-tests",
    apiUrl: "https://pouchi.invalid",
    appId: "app.example.test, other.example.test",
    appOrigin: "https://app.example.test",
  };

  it("mock이면 목 구현이 포트가 된다", async () => {
    const mod = await build({ adapter: "mock" });
    expect(mod.get(POUCHI_PORT)).toBeInstanceOf(MockPouchiAdapter);
  });

  it("beta8이고 설정이 다 있으면 실제 어댑터가 포트가 된다 (뜰 때 파우치에 연결하지 않는다)", async () => {
    const mod = await build(REAL);
    expect(mod.get(POUCHI_PORT)).toBeInstanceOf(SdkPouchiAdapter);
  });

  it("beta8인데 설정이 모자라면 조용히 목으로 바꾸지 않고 뜨지 않는다", async () => {
    await expect(build({ adapter: "beta8" })).rejects.toThrow(/POUCHI_APP_ID/);
    await expect(build({ ...REAL, appOrigin: undefined })).rejects.toThrow(/POUCHI_APP_ORIGIN/);
  });
});
