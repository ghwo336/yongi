import { Module } from "@nestjs/common";
import { ChainReader } from "./chain-reader";
import { CHAIN_SETTINGS, CHAIN_TRANSPORT, defaultChainSettings, defaultTransport } from "./chain.tokens";
import type { ChainSettings } from "./chain.tokens";

/** viem 클라이언트와 읽기. 의존이 없다 (structure.md). 서명, 전송은 없다. */
@Module({
  providers: [
    { provide: CHAIN_SETTINGS, useFactory: defaultChainSettings },
    { provide: CHAIN_TRANSPORT, inject: [CHAIN_SETTINGS], useFactory: (s: ChainSettings) => defaultTransport(s.config) },
    ChainReader,
  ],
  // 중고 에스크로 운영자(market)가 같은 설정과 전송을 쓴다. 서명하는 쪽은 market의 escrow-operator 하나뿐이다.
  exports: [ChainReader, CHAIN_SETTINGS, CHAIN_TRANSPORT],
})
export class ChainModule {}
