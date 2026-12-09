import type { OnApplicationShutdown } from "@nestjs/common";
import { Global, Inject, Module } from "@nestjs/common";
import { drizzle } from "drizzle-orm/node-postgres";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import pg from "pg";
import { APP_CONFIG } from "../config/config";
import type { AppConfig } from "../config/config";
import * as schema from "./schema";

export const PG_POOL = "PG_POOL";
export const DB = "DB";
export type Db = NodePgDatabase<typeof schema>;
/** 트랜잭션 안에서 쓰는 DB 손잡이 (`db.transaction`의 tx). 저장소 메서드가 선택적으로 받아 한 트랜잭션에 묶는다. */
export type DbTx = Parameters<Parameters<Db["transaction"]>[0]>[0];
export type DbPool = pg.Pool;

export function createDb(pool: pg.Pool): Db {
  return drizzle(pool, { schema });
}

/** DB 연결은 여기 하나. 저장소만 `DB` 토큰을 주입받는다 (structure.md: 저장소는 쿼리만). */
@Global()
@Module({
  providers: [
    { provide: PG_POOL, inject: [APP_CONFIG], useFactory: (c: AppConfig): pg.Pool => new pg.Pool({ connectionString: c.databaseUrl, max: 10 }) },
    { provide: DB, inject: [PG_POOL], useFactory: (pool: pg.Pool): Db => createDb(pool) },
  ],
  exports: [PG_POOL, DB],
})
export class DbModule implements OnApplicationShutdown {
  constructor(@Inject(PG_POOL) private readonly pool: pg.Pool) {}

  async onApplicationShutdown(): Promise<void> {
    await this.pool.end();
  }
}
