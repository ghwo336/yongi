import { parseAbi, parseAbiItem } from "viem";

/**
 * 로컬 ABI 조각 (1a). 컨트랙트 레인의 `forge build` 산출물에서 생성한 ABI(`@yongi/shared` abi)가 들어오면
 * `abi.ts`의 한 줄만 그쪽 import로 바꾼다. 이름과 인자는 errand-router.md, escrow.md, money/errors.md 표를 따른다.
 * (확인 필요: 함수 반환 순서와 이벤트 indexed 위치는 생성 ABI로 맞춘다. 오류 인자는 errors.md 표에 적힌 것만 안다.)
 */
export const ERRAND_ROUTER_ABI = parseAbi([
  "error WalletPaused()",
  "error NotEnrolled()",
  "error NoAgentIdentity()",
  "error ServiceInactive(bytes32 serviceId)",
  "error ServiceDisabled(bytes32 serviceId)",
  "error ServiceExpired(bytes32 serviceId, uint64 at)",
  "error BadAmount()",
  "error BadWindow()",
  "error ExceededServicePerTx(uint128 cap, uint256 value)",
  "error ExceededServicePeriodLimit(uint128 limit, uint256 wouldBe, uint64 resetAt)",
  "error ErrandExists(bytes32 errandRef)",
  "error NotPayee()",
  "error NotPaid()",
  "error TransferFailed()",
  "error RegistryNotSet()",
  "error ServiceExists(bytes32 serviceId)",
  "error ZeroPayee()",
  "function enroll()",
  "function setServiceLimit(bytes32 serviceId, bool enabled, uint128 perTxCap, uint128 periodLimit, uint64 windowSec, uint64 expiresAt)",
  "function setServiceEnabled(bytes32 serviceId, bool enabled)",
  "function setPaused(bool paused)",
  "function pay(bytes32 serviceId, bytes32 errandRef, bytes32 quoteHash) payable",
  "function serviceStatus(address wallet, bytes32 serviceId) view returns (bool active, bool enabled, uint128 perTxCap, uint128 periodLimit, uint64 windowSec, uint64 expiresAt, uint128 used, uint64 resetAt)",
  "function paused(address wallet) view returns (bool)",
  "function enrolled(address wallet) view returns (bool)",
  "function payments(bytes32 errandRef) view returns (address payer, bytes32 serviceId, address payee, uint128 amount, uint64 paidAt, uint8 status, bytes32 quoteHash)",
  "event Enrolled(address indexed wallet)",
  "event ServiceLimitSet(address indexed wallet, bytes32 indexed serviceId, bool enabled, uint128 perTxCap, uint128 periodLimit, uint64 windowSec, uint64 expiresAt)",
  "event Paused(address indexed wallet, bool paused)",
  "event ErrandPaid(bytes32 indexed errandRef, address indexed payer, bytes32 serviceId, address payee, uint128 amount, bytes32 quoteHash)",
  "event ErrandRefunded(bytes32 indexed errandRef, address indexed payer, uint128 amount)",
]);

/** MarketEscrow 오류 7개 (escrow.md). 인자는 아직 모른다. */
export const MARKET_ESCROW_ERRORS_ABI = parseAbi([
  "error BadTerms()",
  "error NotFunded()",
  "error WrongState()",
  "error TooEarly()",
  "error TooLate()",
  "error NotResolver()",
  "error TransferFailed()",
]);

/** 마루 PCL 오류 (IPcl, `@maroo-chain/contracts`). 1a는 이름과 인자만 맞춘다. 테스트넷 녹화 바이트는 1b. */
export const PCL_ERRORS_ABI = parseAbi([
  "error ExceededAgentTransferLimit(uint256 max, uint256 value)",
  "error AgentTransferLimitMetadataInvalid(string reason)",
]);

/** ERC-8004 IdentityRegistry에서 읽고 쓰는 함수와 이벤트. */
export const IDENTITY_REGISTRY_ABI = parseAbi([
  "function register() returns (uint256 agentId)",
  "function setMetadata(uint256 agentId, string key, bytes value)",
  "function getMetadata(uint256 agentId, string key) view returns (bytes)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
]);

export const REGISTERED_EVENT = parseAbiItem("event Registered(uint256 indexed agentId, string agentURI, address indexed owner)");

/** EAS (본인 인증 attestation 읽기). 스키마는 Q-11. */
export const EAS_ABI = parseAbi([
  "function getAttestation(bytes32 uid) view returns ((bytes32 uid, bytes32 schema, uint64 time, uint64 expirationTime, uint64 revocationTime, bytes32 refUID, address recipient, address attester, bool revocable, bytes data))",
]);
