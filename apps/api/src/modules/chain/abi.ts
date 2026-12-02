// 이 파일이 ABI의 유일한 import 지점이다.
// ErrandRouter는 forge build 산출물에서 생성한 `@yongi/shared`의 ABI. 나머지(에스크로 오류, PCL 오류, 8004, EAS)는 생성 ABI가 없는 조각이다 (abi.fragments.ts).
export { errandRouterAbi as ERRAND_ROUTER_ABI, marketEscrowAbi as MARKET_ESCROW_ABI } from "@yongi/shared";
export * from "./abi.fragments";
