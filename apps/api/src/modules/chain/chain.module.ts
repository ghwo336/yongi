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
  exports: [ChainReader],
})
export class ChainModule {}
