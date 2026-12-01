import { randomBytes } from "node:crypto";
import pg from "pg";
import { inject } from "vitest";
import { createDb } from "../src/db/db.module";
import type { Db } from "../src/db/db.module";

export type TestDb = { url: string; pool: pg.Pool; db: Db; drop(): Promise<void> };

function withDb(url: string, db: string): string {
  const u = new URL(url);
  u.pathname = "/" + db;
  return u.toString();
}

/** 마이그레이션을 마친 템플릿에서 이 시험 파일 전용 DB 하나를 복사해 만든다. 끝나면 `drop()`. */
export async function createTestDb(): Promise<TestDb> {
  const adminUrl = inject("testAdminUrl");
  const name = "t_" + randomBytes(6).toString("hex");
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  try {
    await admin.query('CREATE DATABASE "' + name + '" TEMPLATE "' + inject("testTemplateDb") + '"');
  } finally {
    await admin.end();
  }
  const url = withDb(adminUrl, name);
  const pool = new pg.Pool({ connectionString: url, max: 5 });
  return {
    url,
    pool,
    db: createDb(pool),
    async drop() {
      await pool.end();
      const a = new pg.Client({ connectionString: adminUrl });
      await a.connect();
      try {
        await a.query('DROP DATABASE IF EXISTS "' + name + '" WITH (FORCE)');
      } finally {
        await a.end();
      }
    },
  };
}
