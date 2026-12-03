import { MockServiceId } from "@yongi/shared";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../test/db";
import type { TestDb } from "../../test/db";
import { DEFAULT_SWITCHES } from "../modules/mocks/mocks.service";
import { runSeed } from "./seed";
import { mockSwitches } from "./schema";

describe("pnpm db:seed (목 스위치 기본 행)", () => {
  let t: TestDb;
  beforeAll(async () => {
    t = await createTestDb();
  });
  afterAll(async () => {
    await t.drop();
  });

  it("네 서비스의 기본 행을 만들고, 다시 돌려도 같고, 운영자가 바꾼 값은 덮어쓰지 않는다", async () => {
    const first = await runSeed(t.url);
    expect(first).toEqual({ mockSwitchesInserted: 4, mockSwitchesKept: 0 });
    const rows = await t.db.select().from(mockSwitches);
    expect(rows.map((r) => r.serviceId).sort()).toEqual([...MockServiceId.options].sort());
    for (const r of rows) expect(r.switchesJson).toEqual(DEFAULT_SWITCHES);

    await t.db.update(mockSwitches).set({ switchesJson: { ...DEFAULT_SWITCHES, enabled: false } }).where(eq(mockSwitches.serviceId, "order-mock"));
    const second = await runSeed(t.url);
    expect(second).toEqual({ mockSwitchesInserted: 0, mockSwitchesKept: 4 });
    const [order] = await t.db.select().from(mockSwitches).where(eq(mockSwitches.serviceId, "order-mock"));
    expect(order?.switchesJson).toEqual({ ...DEFAULT_SWITCHES, enabled: false });
    expect(await t.db.select().from(mockSwitches)).toHaveLength(4);
  });
});
