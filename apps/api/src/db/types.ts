import { customType } from "drizzle-orm/pg-core";

/**
 * aokrw 금액 컬럼: numeric(78,0)을 `bigint`로 읽고 쓴다 (CLAUDE.md 4, data-model.md). number, 실수형 금지.
 * DB는 10진 정수 문자열로 주고받는다.
 */
export const aokrw = customType<{ data: bigint; driverData: string }>({
  dataType: () => "numeric(78,0)",
  toDriver: (value) => value.toString(10),
  fromDriver: (value) => BigInt(value),
});
