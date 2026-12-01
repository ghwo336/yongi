import { describe, expect, it } from "vitest";
import {
  AppError,
  AppErrorCode,
  CONNECTOR_ERROR_CODES,
  ESCROW_ERROR_CODES,
  PCL_ERROR_CODES,
  PCL_ERROR_SELECTOR_CODES,
  codeForPclSelector,
  ROUTER_ERROR_CODES,
  codeForChainError,
  codeForConnectorError,
  httpStatusFor,
} from "./index";

describe("체인 오류 대응표 (errors.md 표 전부)", () => {
  it("ErrandRouter 17개", () => {
    expect(ROUTER_ERROR_CODES).toEqual({
      WalletPaused: "CHAIN_PAUSED",
      NotEnrolled: "CHAIN_NOT_ENROLLED",
      NoAgentIdentity: "CHAIN_NOT_ENROLLED",
      ServiceInactive: "SERVICE_UNAVAILABLE",
      ServiceDisabled: "CHAIN_SERVICE_DISABLED",
      ServiceExpired: "CHAIN_SERVICE_EXPIRED",
      BadAmount: "INTERNAL",
      BadWindow: "INTERNAL",
      ExceededServicePerTx: "CHAIN_SERVICE_PER_TX",
      ExceededServicePeriodLimit: "CHAIN_SERVICE_PERIOD_LIMIT",
      ErrandExists: "CHAIN_DUPLICATE_ERRAND",
      NotPayee: "INTERNAL",
      NotPaid: "INTERNAL",
      TransferFailed: "INTERNAL",
      RegistryNotSet: "INTERNAL",
      ServiceExists: "INTERNAL",
      ZeroPayee: "INTERNAL",
    });
    expect(Object.keys(ROUTER_ERROR_CODES)).toHaveLength(17);
  });

  it("MarketEscrow 10개", () => {
    expect(ESCROW_ERROR_CODES).toEqual({
      BadTerms: "INTERNAL",
      NotFunded: "INTERNAL",
      WrongState: "INTERNAL",
      TooEarly: "INTERNAL",
      TooLate: "MARKET_DISPUTE_CLOSED",
      NotResolver: "INTERNAL",
      NotParty: "INTERNAL",
      BadSignature: "INTERNAL",
      ShipDeadlinePassed: "MARKET_DEAL_EXPIRED",
      TransferFailed: "INTERNAL",
    });
  });

  it("PCL 선택자 0x7365bf4c는 CHAIN_LIMIT_UNSET", () => {
    expect(PCL_ERROR_SELECTOR_CODES["0x7365bf4c"]).toBe("CHAIN_LIMIT_UNSET");
    expect(codeForPclSelector("0x7365bf4c")).toBe("CHAIN_LIMIT_UNSET");
    expect(codeForPclSelector("0x7365BF4C" + "00".repeat(32))).toBe("CHAIN_LIMIT_UNSET");
    expect(codeForPclSelector("0xdeadbeef")).toBeUndefined();
    expect(codeForPclSelector("")).toBeUndefined();
  });

  it("PCL 이름과 연결 오류", () => {
    expect(PCL_ERROR_CODES.ExceededAgentTransferLimit).toBe("CHAIN_PER_TX_LIMIT");
    expect(PCL_ERROR_CODES.AgentTransferLimitMetadataInvalid).toBe("CHAIN_LIMIT_UNSET");
    expect(CONNECTOR_ERROR_CODES).toEqual({
      UNAVAILABLE: "SERVICE_UNAVAILABLE",
      RATE_LIMITED: "SERVICE_UNAVAILABLE",
      NOT_FOUND: "OFFER_NOT_FOUND",
      SOLD_OUT: "OFFER_SOLD_OUT",
      PRICE_CHANGED: "QUOTE_CHANGED",
      AUTH_EXPIRED: "CONNECTION_EXPIRED",
    });
  });

  it("표의 모든 값은 AppErrorCode다", () => {
    const all = [ROUTER_ERROR_CODES, ESCROW_ERROR_CODES, PCL_ERROR_CODES, CONNECTOR_ERROR_CODES];
    for (const table of all) {
      for (const code of Object.values(table)) expect(AppErrorCode.safeParse(code).success).toBe(true);
    }
  });

  it("이름으로 찾기, 모르는 이름은 INTERNAL", () => {
    expect(codeForChainError("router", "ExceededServicePerTx")).toBe("CHAIN_SERVICE_PER_TX");
    expect(codeForChainError("escrow", "TooLate")).toBe("MARKET_DISPUTE_CLOSED");
    expect(codeForChainError("router", "TooLate")).toBe("INTERNAL");
    expect(codeForChainError("pcl", "SomethingNew")).toBe("INTERNAL");
    expect(codeForChainError("router", "toString")).toBe("INTERNAL");
    expect(codeForConnectorError("SOLD_OUT")).toBe("OFFER_SOLD_OUT");
    expect(codeForConnectorError("???")).toBe("INTERNAL");
  });
});

describe("HTTP 상태", () => {
  it("다섯 코드만 따로, 나머지는 409", () => {
    expect(httpStatusFor("VALIDATION")).toBe(400);
    expect(httpStatusFor("AUTH_REQUIRED")).toBe(401);
    expect(httpStatusFor("FORBIDDEN")).toBe(403);
    expect(httpStatusFor("NOT_FOUND")).toBe(404);
    expect(httpStatusFor("INTERNAL")).toBe(500);
    const special = new Set(["VALIDATION", "AUTH_REQUIRED", "FORBIDDEN", "NOT_FOUND", "INTERNAL"]);
    for (const code of AppErrorCode.options) {
      if (!special.has(code)) expect(httpStatusFor(code)).toBe(409);
    }
  });
});

describe("AppError", () => {
  it("코드와 칸 이름을 가진다", () => {
    const e = new AppError("VALIDATION", "이름이 비었어요", { field: "yongiName" });
    expect(e).toBeInstanceOf(Error);
    expect(e.code).toBe("VALIDATION");
    expect(e.field).toBe("yongiName");
    expect(e.facts).toBeUndefined();
  });
});
