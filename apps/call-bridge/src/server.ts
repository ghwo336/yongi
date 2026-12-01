import { createServer, type IncomingMessage, type Server } from "node:http";
import { CallInjectSchema } from "@yongi/shared";
import { verifyRequest } from "./hmac";
import type { Logger } from "./log";
import type { CallManager } from "./manager";

export type HttpRequest = { method: string; path: string; headers: Record<string, string | string[] | undefined>; rawBody: string };
export type HttpResponse = { status: number; body?: unknown };

const MAX_BODY_BYTES = 64 * 1024;
const json = (status: number, code: string, message?: string): HttpResponse => ({ status, body: { code, ...(message ? { message } : {}) } });

/**
 * 브리지 HTTP 경계 (api.md "내부 API"). 소켓 없이 시험할 수 있게 요청 값을 받아 응답 값을 돌려주는 함수로 둔다.
 * 전부 HMAC 서명 필수 (/health는 예외, 비밀을 담지 않는다). 번호 전문은 어떤 응답, 로그에도 싣지 않는다.
 */
export function createHandler(deps: { secret: string; manager: CallManager; now: () => number; log: Logger }) {
  return async (req: HttpRequest): Promise<HttpResponse> => {
    if (req.method === "GET" && req.path === "/health") return { status: 200, body: { ok: true } };

    const auth = verifyRequest(deps.secret, req.headers, req.method, req.path, req.rawBody, deps.now());
    if (!auth.ok) {
      deps.log.warn("서명 거절: " + auth.reason);
      return json(401, "bad_signature", auth.reason);
    }
    if (req.method !== "POST") return json(404, "not_found");

    if (req.path === "/calls") {
      let body: unknown;
      try {
        body = JSON.parse(req.rawBody);
      } catch {
        return json(400, "invalid_body", "JSON이 아니다");
      }
      const r = await deps.manager.start(body);
      if (r.ok) return { status: 204 };
      return json(r.code === "number_not_allowed" ? 403 : 400, r.code, r.message);
    }

    const m = /^\/calls\/([^/]+)\/(inject|hangup|handoff)$/.exec(req.path);
    if (!m) return json(404, "not_found");
    let callRef: string;
    try {
      callRef = decodeURIComponent(m[1] as string);
    } catch {
      return json(400, "invalid_path", "경로가 잘못됐다");
    }
    const action = m[2];

    if (action === "inject") {
      let body: unknown;
      try {
        body = JSON.parse(req.rawBody);
      } catch {
        return json(400, "invalid_body", "JSON이 아니다");
      }
      const parsed = CallInjectSchema.safeParse(body);
      if (!parsed.success) return json(400, "invalid_body", "CallInject가 아니다");
      const r = deps.manager.inject(callRef, parsed.data);
      if (r === "ok") return { status: 204 };
      return r === "unknown_call" ? json(404, "unknown_call") : json(409, r);
    }
    if (action === "hangup") {
      return deps.manager.hangup(callRef) === "ok" ? { status: 204 } : json(404, "unknown_call");
    }
    const r = deps.manager.requestHandoff(callRef);
    if (r === "ok") return { status: 204 };
    return r === "unknown_call" ? json(404, "unknown_call") : json(409, "handoff_not_possible");
  };
}

function readBody(req: IncomingMessage): Promise<string | undefined> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY_BYTES) {
        resolve(undefined);
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", () => resolve(undefined));
  });
}

export function createHttpServer(handler: ReturnType<typeof createHandler>, log: Logger): Server {
  return createServer((req, res) => {
    void (async () => {
      const rawBody = await readBody(req);
      if (rawBody === undefined) {
        res.writeHead(413).end();
        return;
      }
      const path = (req.url ?? "/").split("?")[0] ?? "/";
      try {
        const out = await handler({ method: req.method ?? "GET", path, headers: req.headers, rawBody });
        if (out.body === undefined) {
          res.writeHead(out.status).end();
        } else {
          res.writeHead(out.status, { "content-type": "application/json" }).end(JSON.stringify(out.body));
        }
      } catch (e) {
        log.error("처리 오류: " + (e instanceof Error ? e.name : "알 수 없음"));
        res.writeHead(500).end();
      }
    })();
  });
}
