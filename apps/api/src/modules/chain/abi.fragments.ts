import { parseAbi, parseAbiItem } from "viem";

/**
 * 생성 ABI가 아직 없는 조각만 손으로 둔다 (ErrandRouter는 `@yongi/shared`의 생성 ABI를 쓴다, abi.ts).
 * 이 조각들이 생성 ABI로 바뀌면 이 파일의 해당 줄을 지운다. 이름과 인자는 escrow.md, errors.md를 따르고 확인 필요 표시가 붙은 것은 추정이다.
 */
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
