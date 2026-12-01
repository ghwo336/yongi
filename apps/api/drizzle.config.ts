import { defineConfig } from "drizzle-kit";

// `pnpm --filter @yongi/api db:generate`: 스키마 변경에서 마이그레이션 SQL을 만든다 (DB에 접속하지 않는다).
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema/index.ts",
  out: "./drizzle",
});
