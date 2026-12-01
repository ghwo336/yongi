import { sql } from "drizzle-orm";
import { boolean, pgTable, text, uuid } from "drizzle-orm/pg-core";
import { users } from "./users";

/** agents 모듈만 쓴다. 체인(8004 등록, 한도, 라우터 묶기)이 원본이고 이 행은 캐시다. */
export const agents = pgTable("agents", {
  /** 유니크: 사용자 한 명에 용이 하나. */
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id),
  walletAddress: text("wallet_address").notNull(),
  /** 8004 agent id (십진 문자열). register()를 두 번 부르면 둘 이상일 수 있다. */
  agentIds: text("agent_ids")
    .array()
    .notNull()
    .default(sql`'{}'::text[]`),
  /** ErrandRouter enroll() 끝남 (캐시). */
  boundRouter: boolean("bound_router").notNull().default(false),
  /** 모든 agent id에 TransferLimit이 있음 (캐시. 표에 없던 칸, 보고 대상). */
  limitSet: boolean("limit_set").notNull().default(false),
  /** 체인 멈춤 (캐시). */
  paused: boolean("paused").notNull().default(false),
  species: text("species"),
});
