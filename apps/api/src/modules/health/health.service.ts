import { Inject, Injectable } from "@nestjs/common";
import type { Pool } from "pg";
import { PG_POOL } from "../../db/db.module";
import { CallsService } from "../calls/calls.service";
import { ChainReader } from "../chain/chain-reader";
import { JobsService } from "../jobs/jobs.service";

export type DeepHealth = { ok: boolean; db: boolean; rpcLastBlockAtMs?: number; bridge: boolean; queueBacklog: number };

/**
 * 살아 있음과 의존 상태 (DB, RPC, 브리지, 큐). 공개 경로는 `{ ok }`만 내보내고 버전, 주소, 키 이름을 내보내지 않는다.
 * 브리지 핑은 calls 모듈의 브리지 클라이언트가 짧은 시간 제한(2초)으로 `GET /health`를 한 번 묻는다. 주소가 없거나 못 닿으면 `false`.
 */
@Injectable()
export class HealthService {
  constructor(
    @Inject(PG_POOL) private readonly pool: Pool,
    @Inject(ChainReader) private readonly chain: ChainReader,
    @Inject(CallsService) private readonly calls: CallsService,
    @Inject(JobsService) private readonly jobs: JobsService,
  ) {}

  /** 의존 하나가 죽어도 다른 칸은 그대로 답한다. 판정(ok)은 DB와 큐가 산 것이다. RPC와 브리지는 따로 보인다. */
  async deep(): Promise<DeepHealth> {
    const db = await this.pool.query("select 1").then(
      () => true,
      () => false,
    );
    const rpc = await this.chain.latestBlock().then(
      (b) => b.timestampMs,
      () => undefined,
    );
    const backlog = await this.jobs.backlog().then(
      (n) => n,
      () => -1,
    );
    const bridge = await this.calls.bridgePing().then(
      (up) => up,
      () => false,
    );
    return {
      ok: db && backlog >= 0,
      db,
      ...(rpc === undefined ? {} : { rpcLastBlockAtMs: rpc }),
      bridge,
      queueBacklog: Math.max(backlog, 0),
    };
  }
}
