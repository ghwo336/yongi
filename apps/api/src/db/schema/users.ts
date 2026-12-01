import { boolean, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** users 모듈이 쓴다. 다른 모듈은 UsersService로만 (structure.md). */
export const users = pgTable("users", {
  id: uuid("id").primaryKey(),
  displayName: text("display_name").notNull(),
  yongiName: text("yongi_name"),
  species: text("species"),
  /** E.164 전화번호를 암호화한 값 (`v1:iv:tag:암호문`). 원문 로그 금지. */
  phoneE164Enc: text("phone_e164_enc"),
  serverPaused: boolean("server_paused").notNull().default(false),
  verifyDeferred: boolean("verify_deferred").notNull().default(false),
  wakeDeferred: boolean("wake_deferred").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const pouchiAccounts = pgTable("pouchi_accounts", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id),
  walletId: text("wallet_id").notNull(),
  /** 같은 지갑 주소 = 같은 사용자 (유니크). */
  walletAddress: text("wallet_address").notNull().unique(),
  tenantId: text("tenant_id").notNull(),
  /** 로그인한 앱(플랫폼)의 파우치 앱 ID. 서명 요청에 같이 넘긴다 (로그인 때 갱신, 옛 행은 비어 있다). */
  appId: text("app_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
