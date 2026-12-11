import type pg from "pg";
import { DEMO_BUYERS, DEMO_NAME_PREFIX, DEMO_SELLERS, DEMO_USER_IDS } from "./roster";

export type DemoSeedResult = { inserted: number; kept: number };

/**
 * 데모 사용자 행만 만든다 (users 한 표, 고정 id, 멱등). 지갑, 파우치 계정, 본인 인증, 키는 만들지 않는다.
 * 매물, 구하기는 여기서 만들지 않는다: 켜진 서버의 데모 구동기(DemoPeersDriver)가 실제 서비스 코드로 만든다.
 */
export async function seedDemoUsers(pool: pg.Pool): Promise<DemoSeedResult> {
  let inserted = 0;
  for (const p of [...DEMO_BUYERS, ...DEMO_SELLERS]) {
    const kind = DEMO_BUYERS.some((b) => b.id === p.id) ? "구매자 " : "판매자 ";
    const res = await pool.query(
      "insert into users (id, display_name, yongi_name, species) values ($1, $2, $3, $4) on conflict (id) do nothing",
      [p.id, DEMO_NAME_PREFIX + kind + p.yongiName, p.yongiName, p.species],
    );
    inserted += res.rowCount ?? 0;
  }
  return { inserted, kept: DEMO_USER_IDS.length - inserted };
}

export type DemoResetResult = {
  users: number;
  errands: number;
  deals: number;
  threads: number;
  listings: number;
  wants: number;
  photos: number;
  /** 거래 상대가 데모라서 매물, 구하기를 다시 연 진짜 사용자의 심부름 수. */
  reopened: number;
  /** 지운 사진 행의 저장소 키 (저장소의 파일은 지우지 않는다). */
  photoObjectKeys: string[];
};

/** 이 상태까지만 데모 거래다: 에스크로가 시작된 거래는 지우지 않는다 (돈이 걸렸을 수 있다). */
const RESETTABLE_DEAL_STATUSES = ["matched", "proposed", "seller_agreed", "failed"];
const REOPENABLE_DEAL_STATUSES = ["matched", "proposed", "seller_agreed"];

/**
 * 데모 행만 지운다: 데모 사용자, 그 심부름, 매물, 구하기, 사진 행, 그 거래와 이야기.
 * 진짜 사용자의 행은 지우지 않는다. 데모와 거래하던 진짜 사용자의 매물, 구하기, 심부름은 거래가 없던 상태(열림)로 되돌린다 (그대로 두면 `matched`에 걸려 영영 안 열린다).
 * 에스크로가 시작된 거래가 하나라도 있으면 아무것도 지우지 않고 던진다.
 */
export async function resetDemoPeers(pool: pg.Pool): Promise<DemoResetResult> {
  const client = await pool.connect();
  try {
    await client.query("begin");
    const ids = [...DEMO_USER_IDS];
    const errandIds = (await client.query<{ id: string }>("select id from errands where user_id = any($1::uuid[])", [ids])).rows.map((r) => r.id);
    const deals = (
      await client.query<{ id: string; status: string; listing_id: string; want_id: string; seller_errand_id: string; buyer_errand_id: string; chain_marks: boolean }>(
        "select id, status, listing_id, want_id, seller_errand_id, buyer_errand_id, (escrow_tx is not null or late_payment_at is not null or open_unknown_at is not null) as chain_marks from deals where seller_errand_id = any($1::uuid[]) or buyer_errand_id = any($1::uuid[])",
        [errandIds],
      )
    ).rows;
    // 상태 이름만 보지 않는다: 에스크로 열기를 보냈거나(escrow_tx), 결과를 몰랐거나(open_unknown_at), 늦은 결제가 있었던(late_payment_at) 거래는 체인에 돈이 있을 수 있다
    const blocked = deals.filter((d) => !RESETTABLE_DEAL_STATUSES.includes(d.status) || d.chain_marks);
    if (blocked.length > 0) throw new Error("에스크로가 시작됐거나 체인 흔적이 있는 데모 거래가 있어 지우지 않는다 (" + blocked.map((d) => d.status + (d.chain_marks ? "+체인 흔적" : "")).join(", ") + ")");
    const demoErrands = new Set(errandIds);

    // 1. 데모와 거래하던 진짜 사용자의 쪽을 거래 없던 상태로. 이 명령은 서버와 다른 프로세스라 심부름 바뀜 사건(SSE)을 내지 못한다: 앱은 다음에 읽을 때(탭 이동, 당겨서 새로고침) 바뀐 것을 본다
    let reopened = 0;
    for (const d of deals.filter((x) => REOPENABLE_DEAL_STATUSES.includes(x.status))) {
      for (const side of ["seller", "buyer"] as const) {
        const errandId = side === "seller" ? d.seller_errand_id : d.buyer_errand_id;
        if (demoErrands.has(errandId)) continue;
        if (side === "seller") await client.query("update listings set status = 'listed' where id = $1 and status = 'matched'", [d.listing_id]);
        else await client.query("update wants set status = 'wanting' where id = $1 and status = 'matched'", [d.want_id]);
        const substep = side === "seller" ? "listed" : "wanting";
        const moved = await client.query<{ id: string }>(
          "update errands set status = 'waiting_external', substep = $2, updated_at = now() where id = $1 and status in ('awaiting_confirm', 'waiting_external') returning id",
          [errandId, substep],
        );
        if ((moved.rowCount ?? 0) > 0) {
          reopened += 1;
          await client.query(
            "insert into errand_events (id, errand_id, type, from_status, to_status, source) select gen_random_uuid(), $1, 'market_reopened', null, 'waiting_external', 'demo-peers-reset'",
            [errandId],
          );
        }
      }
    }

    // 2. 이야기, 거래
    const dealIds = deals.map((d) => d.id);
    const threads = await client.query<{ id: string }>("select id from peer_threads where template = 'market' and ref_id = any($1::text[])", [dealIds]);
    const threadIds = threads.rows.map((r) => r.id);
    await client.query("delete from peer_lines where thread_id = any($1::uuid[])", [threadIds]);
    await client.query("delete from peer_threads where id = any($1::uuid[])", [threadIds]);
    await client.query("delete from deal_offers where deal_id = any($1::uuid[])", [dealIds]); // 흥정 값 (Y-41): 거래를 가리키는 외래 키라 먼저
    await client.query("delete from deals where id = any($1::uuid[])", [dealIds]);

    // 3. 데모 사용자의 매물, 구하기, 사진
    const listings = await client.query("delete from listings where user_id = any($1::uuid[])", [ids]);
    const wants = await client.query("delete from wants where user_id = any($1::uuid[])", [ids]);
    const photos = await client.query<{ object_key: string }>("delete from market_photos where user_id = any($1::uuid[]) returning object_key", [ids]);

    // 4. 심부름과 사용자를 가리키는 외래 키 행 (카탈로그에서 찾는다: 표가 늘어도 빠지지 않는다). 심부름을 가리키는 것이 먼저, 사용자를 가리키는 것은 그다음
    const refs = async (target: "errands" | "users"): Promise<{ tbl: string; col: string }[]> =>
      (
        await client.query<{ tbl: string; col: string }>(
          `select c.conrelid::regclass::text as tbl, a.attname as col
             from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
            where c.contype = 'f' and c.confrelid = $1::regclass`,
          [target],
        )
      ).rows;
    for (const r of await refs("errands")) {
      if (r.tbl === "errands") continue;
      await client.query(`delete from ${r.tbl} where ${r.col} = any($1::uuid[])`, [errandIds]);
    }
    for (const r of await refs("users")) {
      if (r.tbl === "errands" || r.tbl === "users") continue;
      await client.query(`delete from ${r.tbl} where ${r.col} = any($1::uuid[])`, [ids]);
    }
    const errandRows = await client.query("delete from errands where user_id = any($1::uuid[])", [ids]);
    const userRows = await client.query("delete from users where id = any($1::uuid[])", [ids]);
    await client.query("commit");
    return {
      users: userRows.rowCount ?? 0,
      errands: errandRows.rowCount ?? 0,
      deals: dealIds.length,
      threads: threadIds.length,
      listings: listings.rowCount ?? 0,
      wants: wants.rowCount ?? 0,
      photos: photos.rowCount ?? 0,
      reopened,
      photoObjectKeys: photos.rows.map((r) => r.object_key),
    };
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}
