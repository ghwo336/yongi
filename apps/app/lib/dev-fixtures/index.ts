import { createApiClient } from "../api";
import type { AppServices } from "../services";
import type { SseTransport } from "../sse";
import { meReply } from "../../testing/mock-api";
import { chatScenario } from "./chat";
import { screenReply } from "./screens";
import type { ChatScenario } from "./chat";

/**
 * 개발 전용 고정 데이터 서버 (EXPO_PUBLIC_DEV_FIXTURES=1 이고 __DEV__ 일 때만 _layout이 끼운다, release 번들에는 불리지 않는다).
 * 실제 컨테이너를 그대로 두고 서버 응답만 흉내 낸다. `yongi://dev/<이름>`이 장면을 바꾼다 (app/dev/[scenario].tsx).
 */
const SCENARIO_URL = "http://localhost:8092/s";
/** 컴퓨터가 정한 장면 글 `이름|경로,경로` (없으면 기본 장면). 장면이 바뀌면 앱을 다시 불러와 처음 상태로 시작한다 (DevWatcher) */
export async function readScenarioText(): Promise<string> {
  try {
    const text = (await (await fetch(SCENARIO_URL)).text()).trim();
    return text === "" ? "train-static|/" : text;
  } catch {
    return "train-static|/";
  }
}
const scenarioNameOf = async (): Promise<string> => (await readScenarioText()).split("|")[0] ?? "train-static";
/** 이 실행에서 이미 적용한 장면 글 */
export const applied: { text: string | undefined } = { text: undefined };

const ME = meReply({ verified: true, species: "flower", yongiName: "꽃용이", awake: true });

function fixtureFetch(): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
    if (url.pathname === "/api/me") return json(ME);
    const scene = await scenarioNameOf();
    if (url.pathname === "/api/chat/history") return json({ messages: chatScenario(scene).history });
    // 시트 안 읽기 상태 (MoreStates 보드): `~slow`는 응답이 오지 않고, `~fail`은 서버 오류
    if (/\/(cancel\/prepare|options\/|perms\/[^/]+$)/.test(url.pathname)) {
      if (scene.endsWith("~slow")) return new Promise<Response>(() => undefined);
      if (scene.endsWith("~fail")) return json({ error: { code: "INTERNAL", message: "고정 데이터 실패" } }, 500);
    }
    // 목록과 상세 첫 불러오기 뼈대 (SkeletonStates 보드): `~slow`는 목록과 상세 응답이 오지 않는다
    if (scene.endsWith("~slow") && /\/(errands|errands\/[^/]+|market\/mine|market\/me\/reputation|services|wallet|peer\/threads)$/.test(url.pathname)) return new Promise<Response>(() => undefined);
    const reply = screenReply(init?.method ?? "GET", url.pathname, url.searchParams, scene);
    if (reply !== undefined) return json(reply);
    return json({ error: { code: "INTERNAL", message: "고정 데이터에 없는 경로: " + url.pathname } }, 500);
  }) as unknown as typeof fetch;
}

export function devFixtureServices(real: AppServices): AppServices {
  const sse: SseTransport = (request, onFrame) => {
    if (request.method !== "GET") return new Promise<void>(() => undefined);
    void scenarioNameOf().then((name) => {
      const scenario: ChatScenario = chatScenario(name);
      (scenario.stream ?? []).forEach((step, index) => {
        setTimeout(() => onFrame({ id: "s" + String(index + 1), data: JSON.stringify(step.event) }), step.afterMs);
      });
    });
    return new Promise<void>(() => undefined);
  };
  const session = { load: async () => "dev", get: () => "dev", set: async () => undefined, clear: async () => undefined, subscribe: () => () => undefined };
  return {
    ...real,
    api: createApiClient({ baseUrl: "https://fixture.invalid", getToken: () => "dev", fetchImpl: fixtureFetch() }),
    session,
    sse,
    push: { ...real.push, hasAsked: async () => true, isGranted: async () => (await scenarioNameOf()) !== "alerts~off" },
  };
}
