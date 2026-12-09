import { API_PREFIX, AppError, ErrorResponseSchema, IDEMPOTENCY_KEY_HEADER, pathParamNames } from "@yongi/shared";
import type { RequestBody, ResponseBody, RouteDef } from "@yongi/shared";
import type { z } from "zod";

/**
 * packages/shared의 경로 정의(zod)로 만든 타입 있는 클라이언트 (structure.md `lib/api.ts`).
 * 요청 본문과 응답은 계약 스키마로 파싱한다. 서버 글을 앱이 꾸미지 않는다.
 * 쓰기 요청은 자동으로 다시 보내지 않는다 (CLAUDE.md 9). 읽기 재시도는 TanStack Query 설정이 한다 (waiting-and-failure.md).
 */

/** SSE가 아닌 경로 (응답이 JSON 또는 204). */
export type PlainRoute = RouteDef & { response: { status: 200; schema: z.ZodType } | { status: 204 } };

type Params<R> = R extends { params: infer P extends z.ZodType } ? { params: z.infer<P> } : unknown;
type Query<R> = R extends { query: infer Q extends z.ZodType } ? { query?: z.infer<Q> } : unknown;
type Body<R> = R extends { body: infer B extends z.ZodType } ? { body: z.infer<B> } : unknown;
type Extras = { idempotencyKey?: string; /** 저장된 세션 대신 이 토큰으로 보낸다 (남은 옛 세션 하나만 서버에서 거둘 때). 이 토큰의 401은 onAuthRequired를 부르지 않는다 */ token?: string; signal?: AbortSignal; /** multipart 경로(사진)의 본문 */ formData?: FormData };

export type RouteInput<R> = Params<R> & Query<R> & Body<R> & Extras;
type CallArgs<R> = Record<never, never> extends RouteInput<R> ? [input?: RouteInput<R>] : [input: RouteInput<R>];

/** 응답을 받지 못했다 (기기 네트워크 오류). 서버가 처리했는지 모른다. */
export class ApiNetworkError extends Error {
  constructor(cause: unknown) {
    super("서버에 닿지 못했다", { cause });
    this.name = "ApiNetworkError";
  }
}

export type ApiClientOptions = {
  baseUrl: string;
  getToken: () => string | null;
  /** 세션이 거절되면(AUTH_REQUIRED, 401) 부른다. Q-30: 앱이 (auth)/start로 보낸다 (Claude 제안, 호재 님 확인 필요). */
  onAuthRequired?: () => void;
  fetchImpl?: typeof fetch;
};

export type ApiClient = {
  call<R extends PlainRoute>(route: R, ...args: CallArgs<R>): Promise<ResponseBody<R>>;
  /** 스트림이 401로 거절됐을 때 부른다. 토큰이 있을 때만 onAuthRequired를 부른다. */
  notifyAuthRequired(): void;
  /** SSE 같은 스트림 요청의 주소, 방식, 머리글, 본문 (lib/sse.ts의 transport가 받는다). 본문은 계약 스키마로 검사한다. */
  streamRequest(
    route: RouteDef,
    input?: { query?: Record<string, string>; lastEventId?: string; body?: unknown; idempotencyKey?: string },
  ): { url: string; method: "GET" | "POST"; headers: Record<string, string>; body?: string };
};

type CallInput = { params?: Record<string, string>; query?: Record<string, string | undefined>; body?: unknown } & Extras;

export function buildPath(route: Pick<RouteDef, "path">, params: Record<string, string> = {}): string {
  let path: string = route.path;
  for (const name of pathParamNames(route.path)) {
    const value = params[name];
    if (value === undefined || value === "") throw new Error("경로 칸이 비었다: " + name);
    path = path.replace(":" + name, encodeURIComponent(value));
  }
  return API_PREFIX + path;
}

function buildQuery(query: Record<string, string | undefined> | undefined): string {
  if (!query) return "";
  const parts = Object.entries(query)
    .filter((entry): entry is [string, string] => entry[1] !== undefined)
    .map(([key, value]) => encodeURIComponent(key) + "=" + encodeURIComponent(value));
  return parts.length > 0 ? "?" + parts.join("&") : "";
}

export function createApiClient(options: ApiClientOptions): ApiClient {
  const doFetch = options.fetchImpl ?? fetch;

  const headers = (extra: Record<string, string> = {}): Record<string, string> => {
    const token = options.getToken();
    return { Accept: "application/json", ...(token ? { Authorization: "Bearer " + token } : {}), ...extra };
  };

  async function call(route: PlainRoute, input: CallInput = {}): Promise<unknown> {
    const url = options.baseUrl + buildPath(route, input.params) + buildQuery(input.query);
    // 토큰을 실어 보냈을 때만 401이 "세션 거절"이다 (세션을 읽기 전에 나간 요청의 401로 로그아웃하지 않는다)
    const tokenSent = input.token === undefined && options.getToken() !== null;
    const requestHeaders = headers({ ...(input.idempotencyKey ? { [IDEMPOTENCY_KEY_HEADER]: input.idempotencyKey } : {}), ...(input.token !== undefined ? { Authorization: "Bearer " + input.token } : {}) });
    let body: string | FormData | undefined;
    if (route.multipart) {
      // Content-Type은 붙이지 않는다 (fetch가 경계값과 함께 정한다)
      body = input.formData;
    } else if (route.body) {
      requestHeaders["Content-Type"] = "application/json";
      body = JSON.stringify(route.body.parse(input.body));
    }
    let response: Response;
    try {
      response = await doFetch(url, { method: route.method, headers: requestHeaders, body, signal: input.signal });
    } catch (error) {
      throw new ApiNetworkError(error);
    }
    if (!response.ok) throw await toAppError(response, tokenSent ? options.onAuthRequired : undefined);
    if (route.response.status === 204) return undefined;
    return route.response.schema.parse(await response.json());
  }

  return {
    call: ((route: PlainRoute, input?: CallInput) => call(route, input)) as ApiClient["call"],
    notifyAuthRequired() {
      if (options.getToken() !== null) options.onAuthRequired?.();
    },
    streamRequest(route, input = {}) {
      const url = options.baseUrl + buildPath(route) + buildQuery(input.query);
      const extra: Record<string, string> = {
        Accept: "text/event-stream",
        ...(input.lastEventId ? { "Last-Event-ID": input.lastEventId } : {}),
        ...(input.idempotencyKey ? { [IDEMPOTENCY_KEY_HEADER]: input.idempotencyKey } : {}),
      };
      const method = route.method === "POST" ? "POST" : "GET";
      if (!route.body) return { url, method, headers: headers(extra) };
      return { url, method, headers: headers({ ...extra, "Content-Type": "application/json" }), body: JSON.stringify(route.body.parse(input.body)) };
    },
  };
}

export async function toAppError(response: Response, onAuthRequired?: () => void): Promise<AppError> {
  let error: AppError | undefined;
  try {
    const parsed = ErrorResponseSchema.safeParse(await response.json());
    if (parsed.success) {
      const { code, message, field, facts, reason } = parsed.data.error;
      error = new AppError(code, message, { ...(field !== undefined ? { field } : {}), ...(facts !== undefined ? { facts } : {}), ...(reason !== undefined ? { reason } : {}) });
    }
  } catch {
    // 본문이 JSON이 아니면 아래 기본 오류
  }
  error ??= new AppError(response.status === 401 ? "AUTH_REQUIRED" : "INTERNAL", "서버 응답 " + String(response.status));
  if (error.code === "AUTH_REQUIRED") onAuthRequired?.();
  return error;
}

export type { RequestBody, ResponseBody };
