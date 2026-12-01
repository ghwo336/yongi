import { sql } from "drizzle-orm";
import { integer, pgTable } from "drizzle-orm/pg-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../test/db";
import type { TestDb } from "../../test/db";
import { runMigrations } from "./migrate";
import { users } from "./schema";
import { aokrw } from "./types";
import { uuidv7 } from "../common/ids";

describe("db", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
  });
  afterAll(async () => {
    await t.drop();
  });

  it("마이그레이션이 최신까지 올라가 있고 다시 돌려도 같다", async () => {
    await runMigrations(t.url);
    const rows = await t.pool.query("select table_name from information_schema.tables where table_schema = 'public' order by 1");
    expect(rows.rows.map((r: { table_name: string }) => r.table_name)).toEqual(expect.arrayContaining(["users", "pouchi_accounts"]));
  });

  it("users 기본값: 서버 멈춤, 인증, 깨우기 미루기는 거짓", async () => {
    const id = uuidv7();
    await t.db.insert(users).values({ id, displayName: "시험" });
    const [row] = await t.db.select().from(users).where(sql`${users.id} = ${id}`);
    expect(row).toMatchObject({ serverPaused: false, verifyDeferred: false, wakeDeferred: false, yongiName: null });
  });

  it("aokrw 컬럼은 numeric(78,0)을 bigint로 왕복한다 (uint128 최댓값 넘어서도)", async () => {
    const money = pgTable("tmp_money", { id: integer("id").primaryKey(), amount: aokrw("amount").notNull() });
    await t.pool.query("create table tmp_money (id integer primary key, amount numeric(78,0) not null)");
    const big = 2n ** 200n + 7n;
    await t.db.insert(money).values([
      { id: 1, amount: big },
      { id: 2, amount: 0n },
    ]);
    const rows = await t.db.select().from(money).orderBy(money.id);
    expect(rows.map((r) => r.amount)).toEqual([big, 0n]);
    expect(typeof rows[0]?.amount).toBe("bigint");
  });
});
