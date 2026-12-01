import type { ErrandKind, ErrandStatus } from "@yongi/shared";
import { errands, users } from "../src/db/schema";
import type { Db } from "../src/db/db.module";
import { uuidv7 } from "../src/common/ids";

/** 시험용 사용자 행 하나 (모듈 서비스를 거치지 않고 바로 넣는다). */
export async function insertUser(db: Db, overrides: Partial<typeof users.$inferInsert> = {}): Promise<string> {
  const id = overrides.id ?? uuidv7();
  await db.insert(users).values({ id, displayName: "시험 사용자", ...overrides });
  return id;
}

export async function insertErrand(
  db: Db,
  userId: string,
  overrides: Partial<typeof errands.$inferInsert> & { kind?: ErrandKind; status?: ErrandStatus } = {},
): Promise<string> {
  const id = overrides.id ?? uuidv7();
  await db.insert(errands).values({ id, userId, kind: "order", status: "draft", ...overrides });
  return id;
}
