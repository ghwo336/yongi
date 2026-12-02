import { integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { errands } from "./errands";
import { users } from "./users";

/** subscriptions 모듈만 쓴다. 구독 행, 주기, 남은 횟수는 연결이 아니라 서버가 갖는다 (subscription.md). */
export const subscriptions = pgTable(
  "subscriptions",
  {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  serviceId: text("service_id").notNull(),
  /** 구독 계획 (`SubscriptionPlan`): 상품, 이름, 한 번에 얼마(aokrw 문자열), 주기, 횟수, 끝나는 날. */
  planJson: jsonb("plan_json").notNull(),
  periodSec: integer("period_sec").notNull(),
  /** 다음 회차 시각. */
  nextAt: timestamp("next_at", { withTimezone: true }),
  /** 남은 회차 수. 비면 끝나는 날까지. */
  remaining: integer("remaining"),
  /** 지금까지 만든 회차 수 (다음 회차 번호는 이 값 + 1). */
  roundsMade: integer("rounds_made").notNull().default(0),
  /** active | paused | ended */
  status: text("status").notNull(),
  /** 구독을 시작한 카드의 심부름 (한도 서명 판정 뒤 이 구독을 만들었다). */
  startErrandId: uuid("start_errand_id"),
  /** 마지막으로 하루 전 알림을 낸 회차 번호. */
  remindedRound: integer("reminded_round").notNull().default(0),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  endedAt: timestamp("ended_at", { withTimezone: true }),
  },
  // 같은 시작 카드로 구독이 둘 생기지 않는다 (사건이 두 번 와도 한 번)
  (t) => [unique("subscriptions_start_errand_uniq").on(t.startErrandId)],
);

/** 회차 하나 = 심부름 하나. (구독, 회차 번호)가 유일해 같은 회차를 두 번 만들지 않는다. */
export const subscriptionRounds = pgTable(
  "subscription_rounds",
  {
    subscriptionId: uuid("subscription_id")
      .notNull()
      .references(() => subscriptions.id, { onDelete: "cascade" }),
    roundNo: integer("round_no").notNull(),
    /** 회차 심부름. 만들기 전에 자리부터 잡으므로 처음에는 비어 있다. */
    errandId: uuid("errand_id").references(() => errands.id, { onDelete: "set null" }),
    /** pending(자리만 잡음) | asked(확인 카드를 냄) | skipped(만들지 않고 건너뜀, 서버 멈춤 등) | failed(만들지 못함) */
    state: text("state").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.subscriptionId, t.roundNo] })],
);
