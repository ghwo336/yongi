import { loadDatabaseUrl } from "../config/config";
import { runSeed } from "./seed";

// `pnpm db:seed`: DATABASE_URL이 가리키는 (이미 마이그레이션한) DB에 목 서비스 스위치 기본 행을 만든다. 다시 돌려도 같다.
try {
  const result = await runSeed(loadDatabaseUrl(process.env));
  console.log(`seed: 목 스위치 새로 ${String(result.mockSwitchesInserted)}개, 이미 있어 그대로 ${String(result.mockSwitchesKept)}개`);
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
}
