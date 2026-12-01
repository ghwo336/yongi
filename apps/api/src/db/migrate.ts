import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { createDb } from "./db.module";

/** 마이그레이션 폴더 (drizzle-kit generate가 쓴다). 마이그레이션은 앞으로만 간다 (되돌리기는 백업 복원). */
export const MIGRATIONS_FOLDER = fileURLToPath(new URL("../../drizzle", import.meta.url));

/** 빈 DB를 최신까지 올린다. 이미 올라간 것은 건너뛴다. */
export async function runMigrations(databaseUrl: string): Promise<void> {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  try {
    await migrate(createDb(pool), { migrationsFolder: MIGRATIONS_FOLDER });
  } finally {
    await pool.end();
  }
}
