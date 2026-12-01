import { jsonb, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";

/** mocks 모듈만 쓴다. 목 서비스 스위치 (api와 작업자가 같이 읽는다). 행이 없으면 기본값 (mocks.service.ts DEFAULT_SWITCHES). */
export const mockSwitches = pgTable("mock_switches", {
  serviceId: text("service_id").primaryKey(),
  switchesJson: jsonb("switches_json").notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * mocks 모듈만 쓴다. 목 서비스가 심부름마다 가진 진행 상태 (연결 패키지가 아니라 mocks 모듈이 쓴다, data-model.md).
 * `payloadJson`이 연결이 `ctx.mock.state.put`으로 넣은 값 그대로다 (연결이 뜻을 정한다). `step`, `nextStepAt`은 `mock.progress` 작업의 자리(작업은 아직 없다).
 */
export const mockOrders = pgTable(
  "mock_orders",
  {
    serviceId: text("service_id").notNull(),
    errandRef: text("errand_ref").notNull(),
    step: text("step"),
    nextStepAt: timestamp("next_step_at", { withTimezone: true }),
    payloadJson: jsonb("payload_json").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.serviceId, t.errandRef] })],
);
