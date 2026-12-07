import { createApiClient } from "../api";
import type { AppServices } from "../services";
import type { SseTransport } from "../sse";
import { meReply } from "../../testing/mock-api";
import { chatScenario } from "./chat";
import type { ChatScenario } from "./chat";

/**
 * 개발 전용 고정 데이터 서버 (EXPO_PUBLIC_DEV_FIXTURES=1 이고 __DEV__ 일 때만 _layout이 끼운다, release 번들에는 불리지 않는다).
 * 실제 컨테이너를 그대로 두고 서버 응답만 흉내 낸다. `yongi://dev/<이름>`이 장면을 바꾼다 (app/dev/[scenario].tsx).
 */
let scenarioName = "train-static";
export const setDevScenario = (name: string): void => {
  scenarioName = name;
};

const ME = meReply({ verified: true, species: "flower", yongiName: "꽃용이", awake: true });

function fixtureFetch(): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = new URL(String(input));
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.pathname === "/api/me") return json(ME);
    if (url.pathname === "/api/chat/history") return json({ messages: chatScenario(scenarioName).history });
    return json({ error: { code: "INTERNAL", message: "고정 데이터에 없는 경로: " + url.pathname } }, 500);
  }) as unknown as typeof fetch;
}

export function devFixtureServices(real: AppServices): AppServices {
  const sse: SseTransport = (request, onFrame) => {
    if (request.method !== "GET") return new Promise<void>(() => undefined);
    const scenario: ChatScenario = chatScenario(scenarioName);
    (scenario.stream ?? []).forEach((step, index) => {
      setTimeout(() => onFrame({ id: "s" + String(index + 1), data: JSON.stringify(step.event) }), step.afterMs);
    });
    return new Promise<void>(() => undefined);
  };
  const session = { load: async () => "dev", get: () => "dev", set: async () => undefined, clear: async () => undefined, subscribe: () => () => undefined };
  return {
    ...real,
    api: createApiClient({ baseUrl: "https://fixture.invalid", getToken: () => "dev", fetchImpl: fixtureFetch() }),
    session,
    sse,
    push: { ...real.push, hasAsked: async () => true, isGranted: async () => true },
  };
}
