import { describe, expect, it } from "vitest";
import { errandRouterAbi } from "./errand-router";
import { ROUTER_ERROR_CODES } from "../errors/chain-errors";

// OpenZeppelin 상속에서 오는 오류. ErrandRouter 자체 오류가 아니라 대응표에 없다.
const INHERITED_ERRORS = [
  "AddressEmptyCode",
  "ERC1967InvalidImplementation",
  "ERC1967NonPayable",
  "FailedCall",
  "InvalidInitialization",
  "NotInitializing",
  "OwnableInvalidOwner",
  "OwnableUnauthorizedAccount",
  "ReentrancyGuardReentrantCall",
  "UUPSUnauthorizedCallContext",
  "UUPSUnsupportedProxiableUUID",
];

describe("errandRouterAbi", () => {
  const abiErrors = errandRouterAbi
    .filter((item) => item.type === "error")
    .map((item) => item.name);

  it("shared 체인 오류 대응표의 이름이 모두 ABI에 있다", () => {
    for (const name of Object.keys(ROUTER_ERROR_CODES)) {
      expect(abiErrors).toContain(name);
    }
  });

  it("ABI 오류는 대응표에 있거나 OpenZeppelin 상속 오류다", () => {
    const unknown = abiErrors.filter(
      (name) => !(name in ROUTER_ERROR_CODES) && !INHERITED_ERRORS.includes(name),
    );
    expect(unknown).toEqual([]);
  });

  it("serviceStatus 출력 순서가 위키(errand-router.md, chain.md)와 같다", () => {
    const fn = errandRouterAbi.find((item) => item.type === "function" && item.name === "serviceStatus");
    expect(fn?.type === "function" ? fn.outputs.map((o) => o.name) : []).toEqual([
      "active",
      "enabled",
      "perTxCap",
      "periodLimit",
      "windowSec",
      "expiresAt",
      "used",
      "resetAt",
    ]);
  });
});
