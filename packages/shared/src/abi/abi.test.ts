import { describe, expect, it } from "vitest";
import { errandRouterAbi } from "./errand-router";
import { marketEscrowAbi } from "./market-escrow";
import { ESCROW_ERROR_CODES, ROUTER_ERROR_CODES } from "../errors/chain-errors";

// OpenZeppelin 상속에서 오는 오류. ErrandRouter 자체 오류가 아니라 대응표에 없다.
const INHERITED_ERRORS = [
  "AddressEmptyCode",
  "ERC1967InvalidImplementation",
  "ERC1967NonPayable",
  "FailedCall",
  "InvalidInitialization",
  "NotInitializing",
  "InvalidShortString",
  "OwnableInvalidOwner",
  "OwnableUnauthorizedAccount",
  "ReentrancyGuardReentrantCall",
  "StringTooLong",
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

describe("marketEscrowAbi", () => {
  const abiErrors = marketEscrowAbi
    .filter((item) => item.type === "error")
    .map((item) => item.name);

  it("shared 에스크로 오류 대응표의 이름이 모두 ABI에 있다", () => {
    for (const name of Object.keys(ESCROW_ERROR_CODES)) {
      expect(abiErrors).toContain(name);
    }
  });

  it("ABI 오류는 대응표에 있거나 OpenZeppelin 상속 오류다 (위키 escrow.md 오류 목록이 전부)", () => {
    const unknown = abiErrors.filter(
      (name) => !(name in ESCROW_ERROR_CODES) && !INHERITED_ERRORS.includes(name),
    );
    expect(unknown).toEqual([]);
  });

  it("오류 이름 집합이 대응표와 정확히 같다 (상속 오류를 뺀 것)", () => {
    const own = abiErrors.filter((name) => !INHERITED_ERRORS.includes(name)).sort();
    expect(own).toEqual(Object.keys(ESCROW_ERROR_CODES).sort());
  });

  it("이벤트가 위키(escrow.md) 목록이다", () => {
    const events = marketEscrowAbi
      .filter((item) => item.type === "event")
      .map((item) => item.name);
    for (const name of ["DealOpened", "Shipped", "Received", "Released", "Disputed", "Resolved", "Refunded", "Settled", "Rescheduled", "CancelledBySeller", "OperatorSet", "ResolverSet"]) {
      expect(events).toContain(name);
    }
  });

  it("함수가 위키(escrow.md) 표와 같다", () => {
    const fns = marketEscrowAbi
      .filter((item) => item.type === "function")
      .map((item) => item.name);
    for (const name of [
      "open",
      "markShipped",
      "markReceived",
      "release",
      "refundUnshipped",
      "dispute",
      "resolve",
      "settleByBoth",
      "refundUnopened",
      "reschedule",
      "cancelBySeller",
    ]) {
      expect(fns).toContain(name);
    }
  });

  it("settleByBoth의 인자는 (errandRef, toSeller, deadline, sigBuyer, sigSeller)", () => {
    const fn = marketEscrowAbi.find((item) => item.type === "function" && item.name === "settleByBoth");
    expect(fn?.type === "function" ? fn.inputs.map((i) => i.name) : []).toEqual([
      "errandRef",
      "toSeller",
      "deadline",
      "sigBuyer",
      "sigSeller",
    ]);
  });

  it("open의 인자는 MarketTerms (errandRef, seller, amount, shipBy, listingHash)", () => {
    const fn = marketEscrowAbi.find((item) => item.type === "function" && item.name === "open");
    const input = fn?.type === "function" ? fn.inputs[0] : undefined;
    expect(input && "components" in input ? input.components.map((c) => c.name) : []).toEqual([
      "errandRef",
      "seller",
      "amount",
      "shipBy",
      "listingHash",
    ]);
  });
});
