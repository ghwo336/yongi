import { getChainConfig } from "@yongi/shared";
import pg from "pg";
import { isLocalDatabaseUrl, loadDatabaseUrl } from "../config/config";
import { resetDemoPeers, seedDemoUsers } from "./rows";

/**
 * `pnpm demo:peers -- --seed | --reset` (개발 전용): DATABASE_URL이 가리키는 DB에 데모 상대 행을 만들거나 지운다 (rows.ts).
 * --seed: 데모 사용자 여섯 명(구매자 셋, 판매자 셋)만 만든다. 지갑, 키, 파우치 계정은 없다. 매물과 구하기는 DEMO_PEERS=1로 뜬 서버가 만든다.
 * --reset: 데모 사용자와 그들의 매물, 구하기, 이야기, 거래만 지운다. 진짜 사용자의 행은 지우지 않는다.
 * 운영(NODE_ENV=production), 메인넷 설정, 원격 DB에서는 돌지 않는다.
 */
function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

const mode = process.argv.includes("--seed") ? "seed" : process.argv.includes("--reset") ? "reset" : undefined;
if (mode === undefined) fail("쓰는 법: pnpm demo:peers -- --seed | --reset");
if (process.env["NODE_ENV"] === "production") fail("데모 상대는 개발 전용이다: NODE_ENV=production에서는 돌지 않는다");
if (getChainConfig().profile !== "testnet") fail("데모 상대는 테스트넷 설정에서만 돈다");

let url: string;
try {
  url = loadDatabaseUrl(process.env);
} catch (e) {
  fail(e instanceof Error ? e.message : String(e));
}
if (!isLocalDatabaseUrl(url)) fail("데모 상대는 이 컴퓨터의 DB(127.0.0.1, localhost)에서만 돈다: DATABASE_URL이 원격이다");
const target = new URL(url);
console.log(`demo:peers ${mode}: DB ${target.hostname}:${target.port || "5432"}${target.pathname}`);
const pool = new pg.Pool({ connectionString: url, max: 1 });
try {
  if (mode === "seed") {
    const r = await seedDemoUsers(pool);
    console.log(`seed: 데모 사용자 새로 ${String(r.inserted)}명, 이미 있어 그대로 ${String(r.kept)}명`);
    console.log("이제 DEMO_PEERS=1로 api와 worker를 띄우고, 앱에서 매물을 올리거나 구하기를 걸면 데모 상대가 나선다.");
  } else {
    const r = await resetDemoPeers(pool);
    console.log(
      `reset: 사용자 ${String(r.users)}, 심부름 ${String(r.errands)}, 거래 ${String(r.deals)}, 이야기 ${String(r.threads)}, 매물 ${String(r.listings)}, 구하기 ${String(r.wants)}, 사진 행 ${String(r.photos)}, 다시 연 내 심부름 ${String(r.reopened)}`,
    );
    if (r.photoObjectKeys.length > 0) console.log("사진 저장소의 파일은 지우지 않았다 (개발 저장소에 남는다): " + r.photoObjectKeys.join(", "));
  }
} catch (e) {
  console.error(e instanceof Error ? e.message : String(e));
  process.exitCode = 1;
} finally {
  await pool.end();
}
