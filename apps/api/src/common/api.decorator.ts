import { applyDecorators, Body, HttpCode, Param, Query, RequestMapping, RequestMethod, UseGuards } from "@nestjs/common";
import type { RouteDef } from "@yongi/shared";
import type { z } from "zod";
import { AdminGuard } from "./guards/admin.guard";
import { InternalSignatureGuard } from "./guards/internal-signature.guard";
import { SessionGuard } from "./guards/session.guard";
import { ZodPipe } from "./pipes/zod.pipe";

/**
 * 컨트롤러 메서드에 shared의 경로 정의(`API_ROUTES.xxx`)를 그대로 붙인다: 메서드, 경로, 응답 상태, 가드(auth).
 * 경로, 메서드, 상태를 컨트롤러에 다시 적지 않는다 (스키마와 경로의 원본은 packages/shared).
 */
export function Api(route: RouteDef): MethodDecorator {
  const guards = route.auth === "session" ? [SessionGuard] : route.auth === "admin" ? [AdminGuard] : route.auth === "hmac" ? [InternalSignatureGuard] : [];
  return applyDecorators(
    RequestMapping({ path: route.path, method: RequestMethod[route.method] }),
    HttpCode(route.response.status),
    ...(guards.length > 0 ? [UseGuards(...guards)] : []),
  );
}

function must<T>(schema: T | undefined, what: string, route: RouteDef): T {
  if (schema === undefined) throw new Error("경로 정의에 " + what + " 스키마가 없다: " + route.method + " " + route.path);
  return schema;
}

/** 요청 본문을 경로 정의의 body 스키마로 파싱해 받는다. */
export const RouteBody = (route: RouteDef): ParameterDecorator => Body(new ZodPipe(must<z.ZodType>(route.body, "body", route)));
export const RouteParams = (route: RouteDef): ParameterDecorator => Param(new ZodPipe(must<z.ZodType>(route.params, "params", route)));
export const RouteQuery = (route: RouteDef): ParameterDecorator => Query(new ZodPipe(must<z.ZodType>(route.query, "query", route)));
