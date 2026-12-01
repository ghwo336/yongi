import { Inject, Injectable } from "@nestjs/common";
import { eq, sql } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { chainCursor } from "../../db/schema";

@Injectable()
export class IndexerRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async get(name: string): Promise<bigint | null> {
    const [row] = await this.db.select().from(chainCursor).where(eq(chainCursor.name, name));
    return row?.lastBlock ?? null;
  }

  /** 앞으로만 간다: 더 작은 값으로는 덮어쓰지 않는다 (두 작업자가 겹쳐 돌아도 커서가 뒤로 가지 않는다). */
  async advance(name: string, lastBlock: bigint): Promise<void> {
    await this.db
      .insert(chainCursor)
      .values({ name, lastBlock })
      .onConflictDoUpdate({ target: chainCursor.name, set: { lastBlock: sql`greatest(${chainCursor.lastBlock}, excluded.last_block)`, updatedAt: new Date() } });
  }
}
