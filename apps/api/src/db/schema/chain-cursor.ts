import { bigint, pgTable, text, timestamp } from "drizzle-orm/pg-core";

/** indexer 모듈만 쓴다. 이름마다 마지막으로 읽은 블록 하나 (ErrandRouter 로그 따라가기). */
export const chainCursor = pgTable("chain_cursor", {
  name: text("name").primaryKey(),
  lastBlock: bigint("last_block", { mode: "bigint" }).notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});
