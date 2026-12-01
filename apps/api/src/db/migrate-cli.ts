import { loadDatabaseUrl } from "../config/config";
import { runMigrations } from "./migrate";

// `pnpm db:migrate`: DATABASE_URL이 가리키는 DB를 최신까지 올린다.
try {
  await runMigrations(loadDatabaseUrl(process.env));
  console.log("migrate: 최신까지 올림");
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}
