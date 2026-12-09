import { z } from "zod";
import { FactLineSchema } from "../domain/fact-line";
import { AppErrorCode } from "../errors/codes";

/**
 * 경로 한 개의 계약 (docs/wiki/tech/server/api.md). 스키마의 원본은 이 폴더(zod)이고 api.md 표는 지도다.
 * 공통: 접두사 `/api`, 세션 `Authorization: Bearer`, 쓰기 요청은 `Idempotency-Key` 헤더(앱이 만든 UUID) 허용.
 * 금액은 aokrw 10진 문자열.
 */
export const API_PREFIX = "/api";
export const IDEMPOTENCY_KEY_HEADER = "Idempotency-Key";

export type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE";

/** session: 사용자 세션. admin: ADMIN_API_KEY. hmac: 서버와 브리지 사이 HMAC 서명 헤더. none: 인증 없음. */
export type RouteAuth = "none" | "session" | "admin" | "hmac";

export type RouteResponse =
  | { status: 200; schema: z.ZodType }
  | { status: 204 }
  /** SSE. schema는 프레임 data의 모양이다. */
  | { status: 200; sse: z.ZodType };

export type RouteDef = {
  /** 경로를 받는 쪽. api 서버 하나와 전화 브리지가 같은 모양 경로(/calls/:callRef/hangup)를 따로 가진다. */
  server: "api" | "bridge";
  method: HttpMethod;
  /** 접두사 `/api`를 뺀 경로. 동적 칸은 `:name`. */
  path: string;
  auth: RouteAuth;
  /** 경로의 `:name` 칸마다 하나씩. */
  params?: z.ZodType;
  query?: z.ZodType;
  /** JSON 본문. multipart는 body 없이 multipart: true. */
  body?: z.ZodType;
  multipart?: boolean;
  response: RouteResponse;
};

export function json<S extends z.ZodType>(schema: S): { status: 200; schema: S } {
  return { status: 200, schema };
}
export const noContent = { status: 204 } as const;
export function sse<S extends z.ZodType>(schema: S): { status: 200; sse: S } {
  return { status: 200, sse: schema };
}

/** 경로 정의에서 요청 본문, 응답 본문 타입을 꺼낸다 (`RequestBody<typeof ROUTES.mePatch>`). */
export type RequestBody<R extends { body?: z.ZodType }> = R["body"] extends z.ZodType ? z.infer<R["body"]> : undefined;
export type ResponseBody<R extends { response: RouteResponse }> = R["response"] extends { schema: infer S extends z.ZodType }
  ? z.infer<S>
  : R["response"] extends { sse: infer S extends z.ZodType }
    ? z.infer<S>
    : undefined;

export const IdParamsSchema = z.object({ id: z.string().min(1) });

/** 에러 응답: `{ error: { code, message, field?, facts?, reason? } }`. */
export const ErrorResponseSchema = z.object({
  error: z.object({
    code: AppErrorCode,
    message: z.string(),
    /** 입력 검증 오류가 붙을 칸 이름 (InputError 보드). */
    field: z.string().optional(),
    facts: z.array(FactLineSchema).optional(),
    /** 같은 거절이 되풀이될 말이라 다시 보내도 소용없을 때 서버가 붙이는 이유 코드 (DR-94, `ChatRejectReason`). 문자열이라 모르는 값도 통과한다: 앱이 아는 코드만 모양을 바꾼다. */
    reason: z.string().optional(),
  }),
});
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;

export function routeKey(r: Pick<RouteDef, "server" | "method" | "path">): string {
  return r.server + " " + r.method + " " + r.path;
}

/** 경로 틀의 `:name` 칸 이름 목록. */
export function pathParamNames(path: string): string[] {
  return Array.from(path.matchAll(/:([A-Za-z][A-Za-z0-9]*)/g), (m) => m[1] ?? "");
}
