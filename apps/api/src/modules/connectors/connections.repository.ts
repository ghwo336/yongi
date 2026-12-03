import { Inject, Injectable } from "@nestjs/common";
import { and, eq } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { connections } from "../../db/schema";

export type ConnectionRow = typeof connections.$inferSelect;

/** connections 쿼리만. 판단은 서비스에 (structure.md). */
@Injectable()
export class ConnectionsRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async listOfUser(userId: string): Promise<ConnectionRow[]> {
    return this.db.select().from(connections).where(eq(connections.userId, userId));
  }

  async find(id: string): Promise<ConnectionRow | undefined> {
    const [row] = await this.db.select().from(connections).where(eq(connections.id, id));
    return row;
  }

  /** (사용자, provider) 하나에 한 행: 다시 연결하면 토큰, 범위, 상태를 새 값으로 바꾼다 (id는 그대로). */
  async upsert(row: typeof connections.$inferInsert): Promise<ConnectionRow> {
    const [saved] = await this.db
      .insert(connections)
      .values(row)
      .onConflictDoUpdate({
        target: [connections.userId, connections.provider],
        set: { scopes: row.scopes, tokenEnc: row.tokenEnc, keyVersion: row.keyVersion, status: row.status, expiresAt: row.expiresAt ?? null },
      })
      .returning();
    if (saved === undefined) throw new Error("연결 저장 실패");
    return saved;
  }

  /** 지운 행을 돌려준다 (없으면 undefined). 사용자까지 맞아야 지운다. */
  async deleteOwned(userId: string, id: string): Promise<ConnectionRow | undefined> {
    const [row] = await this.db.delete(connections).where(and(eq(connections.id, id), eq(connections.userId, userId))).returning();
    return row;
  }

  async deleteAllOf(userId: string): Promise<ConnectionRow[]> {
    return this.db.delete(connections).where(eq(connections.userId, userId)).returning();
  }
}
