import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import pg from "pg";
import type { TestProject } from "vitest/node";
import { runMigrations } from "../src/db/migrate";

/**
 * 통합 시험은 테스트 전용 Postgres가 필요하다 (infra/compose.test.yml: postgres:17-alpine, 127.0.0.1:54329, tmpfs).
 * 닿지 않으면 `docker compose up -d --wait`로 띄운다. 그래도 안 되면 무엇을 해야 하는지 말하고 멈춘다.
 * 다른 Postgres를 쓰려면 TEST_DATABASE_URL (비어 있는 전용 DB여야 한다).
 * 마이그레이션을 한 번 올린 템플릿 DB를 만들고, 시험 파일마다 `CREATE DATABASE ... TEMPLATE`로 복사해 쓴다 (test/db.ts).
 */
const DEFAULT_URL = "postgres://yongi_test:yongi_test@127.0.0.1:54329/yongi_test";
const COMPOSE_FILE = fileURLToPath(new URL("../../../infra/compose.test.yml", import.meta.url));
/** 실행마다 다른 이름: 같은 Postgres를 여러 작업 폴더나 실행이 함께 쓰므로 서로의 템플릿을 지우지 않게 한다. */
export const TEMPLATE_DB = "yongi_tpl_" + process.pid.toString(36) + Date.now().toString(36);

declare module "vitest" {
  export interface ProvidedContext {
    testAdminUrl: string;
    testTemplateDb: string;
  }
}

async function canConnect(url: string): Promise<boolean> {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 2000 });
  try {
    await client.connect();
    await client.query("select 1");
    return true;
  } catch {
    return false;
  } finally {
    await client.end().catch(() => undefined);
  }
}

function withDb(url: string, db: string): string {
  const u = new URL(url);
  u.pathname = "/" + db;
  return u.toString();
}

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const adminUrl = process.env["TEST_DATABASE_URL"] ?? DEFAULT_URL;
  if (!(await canConnect(adminUrl))) {
    if (process.env["TEST_DATABASE_URL"] === undefined) {
      try {
        execFileSync("docker", ["compose", "-f", COMPOSE_FILE, "up", "-d", "--wait"], { stdio: "inherit" });
      } catch {
        // 아래에서 설명과 함께 멈춘다
      }
    }
    if (!(await canConnect(adminUrl))) {
      throw new Error(
        "테스트 Postgres에 닿지 않는다. Docker를 켜고 `docker compose -f infra/compose.test.yml up -d --wait`를 돌리거나 TEST_DATABASE_URL을 정하라.",
      );
    }
  }
  const admin = new pg.Client({ connectionString: adminUrl });
  await admin.connect();
  await admin.query('DROP DATABASE IF EXISTS "' + TEMPLATE_DB + '" WITH (FORCE)');
  await admin.query('CREATE DATABASE "' + TEMPLATE_DB + '"');
  await runMigrations(withDb(adminUrl, TEMPLATE_DB));
  project.provide("testAdminUrl", adminUrl);
  project.provide("testTemplateDb", TEMPLATE_DB);
  return async () => {
    await admin.query('DROP DATABASE IF EXISTS "' + TEMPLATE_DB + '" WITH (FORCE)');
    await admin.end();
  };
}
