import { MockServiceId } from "@yongi/shared";
import type { MockSwitches } from "@yongi/shared";
import pg from "pg";
import { DEFAULT_SWITCHES } from "../modules/mocks/mocks.service";
import { createDb } from "./db.module";
import { mockSwitches } from "./schema";

export type SeedResult = { mockSwitchesInserted: number; mockSwitchesKept: number };

/**
 * `pnpm db:seed`: 목 서비스 스위치의 기본 행을 만든다 (mocks.md: 행이 없으면 켜짐, 거절과 매진 0, 가격 그대로).
 * 멱등: 이미 있는 행은 건드리지 않는다 (운영자가 바꾼 스위치를 덮어쓰지 않는다). 그 밖은 하지 않는다:
 * - 번호 목록(`allowed_numbers`)은 운영자 API로만 바꾼다 (calls.md, demo-twilio.md). 번호 원문이 필요해 시드로 넣지 않는다.
 * - 체인 일(목 서비스 정산 주소 등록)은 배포 스크립트의 몫이다 (mock-services.md "db:seed는 등록하지 않는다").
 * - 키, 지갑, 사용자 데이터는 만들지 않는다.
 */
export async function runSeed(databaseUrl: string, defaults: MockSwitches = DEFAULT_SWITCHES): Promise<SeedResult> {
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  try {
    const db = createDb(pool);
    const inserted = await db
      .insert(mockSwitches)
      .values(MockServiceId.options.map((serviceId) => ({ serviceId, switchesJson: defaults })))
      .onConflictDoNothing({ target: mockSwitches.serviceId })
      .returning({ serviceId: mockSwitches.serviceId });
    return { mockSwitchesInserted: inserted.length, mockSwitchesKept: MockServiceId.options.length - inserted.length };
  } finally {
    await pool.end();
  }
}
