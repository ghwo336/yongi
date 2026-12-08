import { index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { users } from "./users";

/**
 * writes 모듈만 쓴다. 쓰기 확인 카드 하나 (일정 만들기, tool-grades.md). 모델이 `propose_write`로 카드를 띄울 때 한 행이 생기고,
 * 사용자가 누른 뒤 서버가 이 행의 `payload`로만 서비스에 쓴다 (확인 요청은 보낼 내용을 받지 않는다).
 * state: proposed (카드가 떠 있음) | executing (서비스를 부르는 중, 한 번만) | sent | failed | unknown | declined.
 * `consents.write_id`가 이 행을 가리킨다 (행이 지워지면 토큰도). 돈 칸이 없다.
 */
export const writes = pgTable(
  "writes",
  {
    /** 서버가 만든 UUID (모델이 정하지 않는다). 구글 일정 id가 여기서 만들어져 같은 쓰기는 두 번 들어가지 않는다. */
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    serviceId: text("service_id").notNull(),
    action: text("action").notNull(),
    /** 서버가 정규화한 보낼 내용. 카드 글과 실제 쓰기가 모두 이것에서 나온다. */
    payload: jsonb("payload").notNull(),
    /** payload 전체의 해시. 확인 토큰이 이 값에 묶인다. */
    payloadHash: text("payload_hash").notNull(),
    state: text("state").notNull(),
    /** failed일 때 카드에 보인 서버 글 */
    errorText: text("error_text"),
    /** 서비스를 부른(또는 부르기를 끝낸) 시각 */
    resultAt: timestamp("result_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("writes_user_idx").on(t.userId, t.createdAt)],
);
