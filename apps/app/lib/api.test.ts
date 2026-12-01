import { API_ROUTES } from "@yongi/shared";
import { ApiNetworkError, buildPath, createApiClient } from "./api";

function jsonResponse(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

const ME = {
  user: { displayName: "호재", verifyDeferred: false, wakeDeferred: false },
  agent: { awake: false, wakeSteps: [] },
  identity: { verified: false },
};

function setup(respond: (url: string, init: RequestInit) => Response | Promise<Response>, token: string | null = "tok") {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = jest.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return respond(String(url), init ?? {});
  });
  const onAuthRequired = jest.fn();
  const client = createApiClient({ baseUrl: "https://api.example", getToken: () => token, onAuthRequired, fetchImpl: fetchImpl as unknown as typeof fetch });
  return { client, calls, fetchImpl, onAuthRequired };
}

describe("api 클라이언트", () => {
  it("GET: 접두사, 세션 머리글, 응답을 스키마로 파싱", async () => {
    const { client, calls } = setup(() => jsonResponse(200, ME));
    const me = await client.call(API_ROUTES.meGet);
    expect(me.user.displayName).toBe("호재");
    expect(calls[0]?.url).toBe("https://api.example/api/me");
    expect(calls[0]?.init.method).toBe("GET");
    expect((calls[0]?.init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
  });

  it("세션이 없으면 Authorization을 보내지 않는다", async () => {
    const { client, calls } = setup(() => jsonResponse(200, ME), null);
    await client.call(API_ROUTES.meGet);
    expect((calls[0]?.init.headers as Record<string, string>).Authorization).toBeUndefined();
  });

  it("PATCH: 본문을 스키마로 검사해 JSON으로 보낸다", async () => {
    const { client, calls } = setup(() => jsonResponse(200, { user: ME.user }));
    await client.call(API_ROUTES.mePatch, { body: { species: "flower", yongiName: "꽃용이" } });
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ species: "flower", yongiName: "꽃용이" });
    await expect(client.call(API_ROUTES.mePatch, { body: { species: "dragon" as never } })).rejects.toThrow();
    expect(calls).toHaveLength(1);
  });

  it("쿼리와 멱등 키", async () => {
    const { client, calls } = setup(() => jsonResponse(200, { messages: [] }));
    await client.call(API_ROUTES.chatHistory, { query: { since: "a b" } });
    expect(calls[0]?.url).toBe("https://api.example/api/chat/history?since=a%20b");
    await client.call(API_ROUTES.pushToken, { body: { token: "t", platform: "ios" }, idempotencyKey: "k1" }).catch(() => undefined);
    expect((calls[1]?.init.headers as Record<string, string>)["Idempotency-Key"]).toBe("k1");
  });

  it("204는 undefined", async () => {
    const { client } = setup(() => new Response(null, { status: 204 }));
    await expect(client.call(API_ROUTES.pushToken, { body: { token: "t", platform: "android" } })).resolves.toBeUndefined();
  });

  it("오류 본문은 AppError로, 입력 칸 이름과 함께", async () => {
    const { client } = setup(() => jsonResponse(400, { error: { code: "VALIDATION", message: "이름이 너무 길어요", field: "yongiName" } }));
    await expect(client.call(API_ROUTES.mePatch, { body: { yongiName: "x" } })).rejects.toMatchObject({ code: "VALIDATION", message: "이름이 너무 길어요", field: "yongiName" });
  });

  it("AUTH_REQUIRED면 onAuthRequired를 부른다", async () => {
    const { client, onAuthRequired } = setup(() => jsonResponse(401, { error: { code: "AUTH_REQUIRED", message: "x" } }));
    await expect(client.call(API_ROUTES.meGet)).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
    expect(onAuthRequired).toHaveBeenCalledTimes(1);
  });

  it("토큰 없이 보낸 요청의 401은 onAuthRequired를 부르지 않는다 (세션을 읽기 전 요청)", async () => {
    const { client, onAuthRequired } = setup(() => jsonResponse(401, { error: { code: "AUTH_REQUIRED", message: "x" } }), null);
    await expect(client.call(API_ROUTES.meGet)).rejects.toMatchObject({ code: "AUTH_REQUIRED" });
    expect(onAuthRequired).not.toHaveBeenCalled();
    client.notifyAuthRequired();
    expect(onAuthRequired).not.toHaveBeenCalled();
  });

  it("notifyAuthRequired는 토큰이 있을 때 onAuthRequired를 부른다", () => {
    const { client, onAuthRequired } = setup(() => jsonResponse(200, {}));
    client.notifyAuthRequired();
    expect(onAuthRequired).toHaveBeenCalledTimes(1);
  });

  it("네트워크 오류는 ApiNetworkError이고 쓰기를 다시 보내지 않는다", async () => {
    const { client, fetchImpl } = setup(() => {
      throw new TypeError("Network request failed");
    });
    await expect(client.call(API_ROUTES.mePatch, { body: { yongiName: "x" } })).rejects.toBeInstanceOf(ApiNetworkError);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("JSON이 아닌 오류 응답은 INTERNAL", async () => {
    const { client } = setup(() => new Response("<html>", { status: 502 }));
    await expect(client.call(API_ROUTES.meGet)).rejects.toMatchObject({ code: "INTERNAL" });
  });

  it("경로 칸을 채우고 비면 거절", () => {
    expect(buildPath({ path: "/errands/:id" }, { id: "a/b" })).toBe("/api/errands/a%2Fb");
    expect(() => buildPath({ path: "/errands/:id" })).toThrow();
  });

  it("스트림 POST 요청: 본문을 스키마로 검사해 담는다", () => {
    const { client } = setup(() => jsonResponse(200, {}));
    const request = client.streamRequest(API_ROUTES.chatMessages, { body: { text: "안녕", clientMessageId: "c1" } });
    expect(request.method).toBe("POST");
    expect(JSON.parse(request.body ?? "")).toEqual({ text: "안녕", clientMessageId: "c1" });
    expect(request.headers["Content-Type"]).toBe("application/json");
    expect(() => client.streamRequest(API_ROUTES.chatMessages, { body: { text: "" } })).toThrow();
  });

  it("스트림 요청: 주소와 Last-Event-ID", () => {
    const { client } = setup(() => jsonResponse(200, {}));
    const request = client.streamRequest(API_ROUTES.chatStream, { lastEventId: "e1" });
    expect(request.url).toBe("https://api.example/api/chat/stream");
    expect(request.method).toBe("GET");
    expect(request.headers).toMatchObject({ Accept: "text/event-stream", "Last-Event-ID": "e1", Authorization: "Bearer tok" });
  });
});
