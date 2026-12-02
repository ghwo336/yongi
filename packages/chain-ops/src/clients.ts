import { createPublicClient, createWalletClient, defineChain, http } from "viem";
import type { Account, Address, Chain, Hex, PublicClient, TransactionReceipt } from "viem";
import type { ChainConfig } from "@yongi/shared";

export function chainFor(config: ChainConfig, rpcUrl: string): Chain {
  return defineChain({
    id: config.chainId,
    name: config.name,
    nativeCurrency: { name: config.nativeDenom, symbol: "OKRW", decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
  });
}

export function publicClientFor(config: ChainConfig, rpcUrl: string): PublicClient {
  return createPublicClient({ chain: chainFor(config, rpcUrl), transport: http(rpcUrl) });
}

export type TxRequest = {
  label: string;
  to?: Address;
  data: Hex;
  value?: bigint;
  gas?: bigint;
  maxFeePerGas?: bigint;
  maxPriorityFeePerGas?: bigint;
};

/** 거래를 보내고 영수증을 기다리는 쪽. 서명 계정(실제 보내기)이나 anvil 가장 계정(시뮬레이션) 둘 다 이 모양이다. */
export type Sender = {
  address: Address;
  send(tx: TxRequest): Promise<TransactionReceipt>;
};

export function senderFor(config: ChainConfig, rpcUrl: string, account: Account | Address, onSend?: (tx: TxRequest) => void): Sender {
  const chain = chainFor(config, rpcUrl);
  const wallet = createWalletClient({ account, chain, transport: http(rpcUrl) });
  const pub = createPublicClient({ chain, transport: http(rpcUrl) });
  const address = typeof account === "string" ? account : account.address;
  return {
    address,
    async send(tx) {
      onSend?.(tx);
      const hash = await wallet.sendTransaction({
        account,
        chain,
        ...(tx.to === undefined ? {} : { to: tx.to }),
        data: tx.data,
        ...(tx.value === undefined ? {} : { value: tx.value }),
        ...(tx.gas === undefined ? {} : { gas: tx.gas }),
        ...(tx.maxFeePerGas === undefined ? {} : { maxFeePerGas: tx.maxFeePerGas }),
        ...(tx.maxPriorityFeePerGas === undefined ? {} : { maxPriorityFeePerGas: tx.maxPriorityFeePerGas }),
      });
      const receipt = await pub.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error(tx.label + " 거래가 되돌려졌다 (" + hash + ")");
      return receipt;
    },
  };
}
