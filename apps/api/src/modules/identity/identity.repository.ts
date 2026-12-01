import { Inject, Injectable } from "@nestjs/common";
import { eq } from "drizzle-orm";
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { identities } from "../../db/schema";

export type IdentityRow = typeof identities.$inferSelect;

@Injectable()
export class IdentityRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async find(userId: string): Promise<IdentityRow | undefined> {
    const [row] = await this.db.select().from(identities).where(eq(identities.userId, userId));
    return row;
  }

  async upsert(row: typeof identities.$inferInsert): Promise<void> {
    await this.db
      .insert(identities)
      .values(row)
      .onConflictDoUpdate({ target: identities.userId, set: { provider: row.provider, attestationUid: row.attestationUid, status: row.status, checkedAt: row.checkedAt } });
  }

  async remove(userId: string): Promise<void> {
    await this.db.delete(identities).where(eq(identities.userId, userId));
  }
}
