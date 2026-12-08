import { ACCOUNT_ROUTES } from "./routes-account";
import { ERRAND_ROUTES } from "./routes-errands";
import { INTERNAL_ROUTES } from "./routes-internal";
import { ADMIN_ROUTES, MARKET_ROUTES } from "./routes-market";
import { WRITE_ROUTES } from "./routes-writes";
import type { RouteDef } from "./route";

/** api.md 표의 모든 경로. 경로 하나 = 요청, 응답 zod 스키마 하나. */
export const API_ROUTES = {
  ...ACCOUNT_ROUTES,
  ...ERRAND_ROUTES,
  ...MARKET_ROUTES,
  ...WRITE_ROUTES,
  ...ADMIN_ROUTES,
  ...INTERNAL_ROUTES,
} as const satisfies Record<string, RouteDef>;
export type ApiRouteName = keyof typeof API_ROUTES;
