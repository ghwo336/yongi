import { render, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";
import { createApiClient } from "../../../lib/api";
import { createSessionStore, SESSION_KEY } from "../../../lib/session";
import { createQueryClient } from "../../../lib/services";
import type { AppServices } from "../../../lib/services";
import { memoryStorage } from "../../../testing/render";
import { meReply } from "../../../testing/mock-api";
import { resetRouter } from "../../../testing/router";
import { useMe } from "../../me/hooks/use-me";
import { AppRoot } from "./AppRoot";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);
jest.mock("expo-splash-screen", () => ({ hideAsync: jest.fn(async () => undefined), preventAutoHideAsync: jest.fn(async () => undefined) }));

beforeEach(resetRouter);

/** 보호된 화면 대신 GET /me를 바로 묻는 자리 (Home의 useMe, useChatItems가 하는 일) */
function Protected() {
  const me = useMe();
  return <Text>{me.data ? "안녕 " + me.data.user.displayName : "읽는 중"}</Text>;
}

describe("루트 틀: 저장된 세션으로 앱을 켠다", () => {
  it("세션을 읽은 뒤에 보호된 요청을 보내므로 로그아웃되지 않는다", async () => {
    const storage = memoryStorage({ [SESSION_KEY]: "stored-token" });
    const session = createSessionStore(storage);
    const authHeaders: (string | undefined)[] = [];
    const fetchImpl = async (_url: string | URL | Request, init?: RequestInit): Promise<Response> => {
      const auth = (init?.headers as Record<string, string> | undefined)?.Authorization;
      authHeaders.push(auth);
      if (!auth) return new Response(JSON.stringify({ error: { code: "AUTH_REQUIRED", message: "x" } }), { status: 401 });
      return new Response(JSON.stringify(meReply({ verified: true, species: "flower", yongiName: "꽃용이", awake: true })), { status: 200 });
    };
    const onAuthRequired = jest.fn(() => void session.clear());
    const services: AppServices = {
      api: createApiClient({ baseUrl: "https://api.test", getToken: () => session.get(), onAuthRequired, fetchImpl: fetchImpl as unknown as typeof fetch }),
      session,
      sse: () => new Promise<void>(() => undefined),
      pouchi: { login: jest.fn(), openSignRequest: jest.fn(), signSiweMessage: jest.fn(), logout: jest.fn() },
      push: { hasAsked: async () => true, requestPermission: async () => ({ granted: false, platform: "ios" as const }), isGranted: async () => false, openSettings: async () => undefined, onOpened: () => () => undefined, initialOpened: async () => undefined },
      kyc: { login: jest.fn(), request: jest.fn(), verify: jest.fn(), clear: jest.fn() },
      google: { authorize: async () => null },
      haptics: { impactLight: jest.fn(), success: jest.fn(), warning: jest.fn(), selection: jest.fn() },
      clipboard: { copy: async () => undefined },
      links: { openExternal: async () => undefined, openTel: async () => undefined },
      photos: { pick: async () => [], capture: async () => ({ status: "canceled" }) },
      introVideoUrl: "",
    };
    await render(
      <AppRoot services={services} queryClient={createQueryClient()}>
        <Protected />
      </AppRoot>,
    );
    await waitFor(() => expect(screen.getByText("안녕 호재")).toBeTruthy());
    expect(onAuthRequired).not.toHaveBeenCalled();
    expect(await storage.getItemAsync(SESSION_KEY)).toBe("stored-token");
    expect(authHeaders.every((header) => header === "Bearer stored-token")).toBe(true);
  });
});
