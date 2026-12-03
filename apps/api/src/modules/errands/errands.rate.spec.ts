import { EventEmitter2 } from "@nestjs/event-emitter";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestDb } from "../../../test/db";
import type { TestDb } from "../../../test/db";
import { insertErrand, insertUser } from "../../../test/fixtures";
import { errandRatings } from "../../db/schema";
import { ErrandsRepository } from "./errands.repository";
import { ErrandsService } from "./errands.service";

describe("얼굴 평가 (errands.rate)", () => {
  let t: TestDb;
  let svc: ErrandsService;
  beforeAll(async () => {
    t = await createTestDb();
    svc = new ErrandsService(new ErrandsRepository(t.db), new EventEmitter2());
  });
  afterAll(async () => {
    await t.drop();
  });
  const faceOf = async (errandId: string): Promise<number | undefined> => (await t.db.select().from(errandRatings).where(eq(errandRatings.errandId, errandId)))[0]?.face;

  it("끝난 주문은 평가를 저장하고, 또 와도 먼저 한 평가가 남는다 (멱등)", async () => {
    const u = await insertUser(t.db);
    const e = await insertErrand(t.db, u, { kind: "order", status: "done" });
    await svc.rate(u, e, 3);
    await svc.rate(u, e, 3);
    await svc.rate(u, e, 1);
    expect(await faceOf(e)).toBe(3);
  });

  it("끝나지 않은 주문이나 주문이 아닌 심부름은 VALIDATION, 저장 없음", async () => {
    const u = await insertUser(t.db);
    const running = await insertErrand(t.db, u, { kind: "order", status: "running" });
    const reservation = await insertErrand(t.db, u, { kind: "reservation", status: "done" });
    await expect(svc.rate(u, running, 2)).rejects.toMatchObject({ code: "VALIDATION" });
    await expect(svc.rate(u, reservation, 2)).rejects.toMatchObject({ code: "VALIDATION" });
    expect(await faceOf(running)).toBeUndefined();
    expect(await faceOf(reservation)).toBeUndefined();
  });

  it("남의 심부름과 없는 심부름은 NOT_FOUND", async () => {
    const owner = await insertUser(t.db);
    const other = await insertUser(t.db);
    const e = await insertErrand(t.db, owner, { kind: "order", status: "done" });
    await expect(svc.rate(other, e, 3)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(svc.rate(owner, "nope", 3)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(await faceOf(e)).toBeUndefined();
  });
});
