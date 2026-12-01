import { createApiClient } from "../lib/api";
import type { ApiClient } from "../lib/api";

/** 시험용 목 서버. "METHOD /api/경로" 하나마다 응답을 정한다. 정하지 않은 경로는 500으로 실패해 빠뜨린 것을 알린다. */
export type MockReply = { status?: number; body?: unknown };
export type MockHandler = MockReply | ((request: { url: URL; body: unknown; headers: Record<string, string> }) => MockReply | Promise<MockReply>);

export type MockApi = {
  client: ApiClient;
  /** 받은 요청 기록 */
  requests: { key: string; body: unknown; query: Record<string, string> }[];
  /** 경로의 응답을 바꾼다 */
  on(key: string, handler: MockHandler): void;
  /** 그 경로를 몇 번 불렀나 */
  count(key: string): number;
};

export function createMockApi(handlers: Record<string, MockHandler> = {}, options: { token?: string | null; onAuthRequired?: () => void } = {}): MockApi {
  const table = { ...handlers };
  const requests: MockApi["requests"] = [];
  const fetchImpl = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    const url = new URL(String(input));
    const key = (init?.method ?? "GET") + " " + url.pathname;
    const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
    requests.push({ key, body, query: Object.fromEntries(url.searchParams.entries()) });
    const handler = table[key];
    if (!handler) return new Response(JSON.stringify({ error: { code: "INTERNAL", message: "목 서버에 없는 경로: " + key } }), { status: 500 });
    const reply = typeof handler === "function" ? await handler({ url, body, headers: (init?.headers ?? {}) as Record<string, string> }) : handler;
    const status = reply.status ?? 200;
    return new Response(status === 204 ? null : JSON.stringify(reply.body ?? {}), { status });
  };
  const client = createApiClient({
    baseUrl: "https://api.test",
    getToken: () => (options.token === undefined ? "test-token" : options.token),
    ...(options.onAuthRequired ? { onAuthRequired: options.onAuthRequired } : {}),
    fetchImpl: fetchImpl as unknown as typeof fetch,
  });
  return {
    client,
    requests,
    on: (key, handler) => {
      table[key] = handler;
    },
    count: (key) => requests.filter((request) => request.key === key).length,
  };
}

/** GET /me 응답 만들기 */
export function meReply(patch: {
  verified?: boolean;
  verifyDeferred?: boolean;
  species?: "forest" | "water" | "flower" | "star";
  yongiName?: string;
  awake?: boolean;
  wakeDeferred?: boolean;
  displayName?: string;
  wakeSteps?: { id: "register" | "transferLimit" | "enroll"; label: string; state: "done" | "now" | "todo" }[];
} = {}) {
  const name = patch.yongiName;
  return {
    user: {
      displayName: patch.displayName ?? "호재",
      ...(name !== undefined ? { yongiName: name, yongiNameForms: { subject: name + "가", topic: name + "는", object: name + "를" } } : {}),
      ...(patch.species ? { species: patch.species } : {}),
      verifyDeferred: patch.verifyDeferred ?? false,
      wakeDeferred: patch.wakeDeferred ?? false,
    },
    agent: {
      awake: patch.awake ?? false,
      wakeSteps: patch.wakeSteps ?? [
        { id: "register", label: "꽃용이 신분증 만들기", state: "todo" },
        { id: "transferLimit", label: "한 번에 쓸 돈 정하기 (50,000원)", state: "todo" },
        { id: "enroll", label: "심부름 길 열기", state: "todo" },
      ],
    },
    identity: { verified: patch.verified ?? false },
  };
}
