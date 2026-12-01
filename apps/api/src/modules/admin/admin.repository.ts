import { Inject, Injectable } from "@nestjs/common";
import { DB } from "../../db/db.module";
import type { Db } from "../../db/db.module";
import { auditLog } from "../../db/schema";

/** 쿼리만 (structure.md). 운영자 행동 기록. */
@Injectable()
export class AdminRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insertAudit(row: typeof auditLog.$inferInsert): Promise<void> {
    await this.db.insert(auditLog).values(row);
  }
}
