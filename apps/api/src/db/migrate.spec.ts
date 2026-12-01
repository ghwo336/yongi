import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { describe, expect, it } from "vitest";
import { inject } from "vitest";

const run = promisify(execFile);
const API_DIR = fileURLToPath(new URL("../..", import.meta.url));

function withDb(url: string, db: string): string {
  const u = new URL(url);
  u.pathname = "/" + db;
  return u.toString();
}

describe("pnpm db:migrate (빈 DB에서 최신까지)", () => {
  it("빈 DB를 올리고, 다시 돌려도 같고, DATABASE_URL이 비면 이름을 말하고 실패한다", async () => {
    const adminUrl = inject("testAdminUrl");
    const name = "t_empty_" + Date.now().toString(36);
    const admin = new pg.Client({ connectionString: adminUrl });
    await admin.connect();
    await admin.query('CREATE DATABASE "' + name + '"');
    try {
      const env = { ...process.env, DATABASE_URL: withDb(adminUrl, name) };
      const cli = ["exec", "tsx", "src/db/migrate-cli.ts"];
      const first = await run("pnpm", cli, { cwd: API_DIR, env });
      expect(first.stdout).toContain("최신까지");
      await run("pnpm", cli, { cwd: API_DIR, env });
      const probe = new pg.Client({ connectionString: withDb(adminUrl, name) });
      await probe.connect();
      const tables = await probe.query("select table_name from information_schema.tables where table_schema = 'public'");
      await probe.end();
      expect(tables.rows.map((r: { table_name: string }) => r.table_name)).toContain("users");

      const missing = { ...process.env, DATABASE_URL: "" };
      await expect(run("pnpm", cli, { cwd: API_DIR, env: missing })).rejects.toMatchObject({ stderr: expect.stringContaining("DATABASE_URL") });
    } finally {
      await admin.query('DROP DATABASE IF EXISTS "' + name + '" WITH (FORCE)');
      await admin.end();
    }
  }, 90_000);
});
