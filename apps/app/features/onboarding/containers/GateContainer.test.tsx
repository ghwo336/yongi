import { waitFor } from "@testing-library/react-native";
import * as SplashScreen from "expo-splash-screen";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { meReply } from "../../../testing/mock-api";
import { mockRouter, resetRouter } from "../../../testing/router";
import { GateContainer } from "./GateContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);
jest.mock("expo-splash-screen", () => ({ hideAsync: jest.fn(async () => undefined), preventAutoHideAsync: jest.fn(async () => undefined) }));

beforeEach(() => {
  resetRouter();
  jest.mocked(SplashScreen.hideAsync).mockClear();
});

describe("세션 문지기", () => {
  it("세션이 없으면 Start로 보내고, /me는 묻지 않는다", async () => {
    const app = createTestApp();
    await renderWithApp(<GateContainer />, app);
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/start"));
    expect(app.mockApi.requests).toHaveLength(0);
    expect(SplashScreen.hideAsync).toHaveBeenCalled();
  });

  it("세션이 있으면 /me와 알림 권한으로 표대로: 종이 없으면 Pick(문지기가 바로 놓음)", async () => {
    const app = createTestApp({ handlers: { "GET /api/me": { body: meReply({ verified: true }) } } });
    await app.session.set("S1");
    // load가 저장소에서 읽는다
    await renderWithApp(<GateContainer />, app);
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/pick"));
  });

  it("다 끝난 사람은 대화 탭으로", async () => {
    const app = createTestApp({ handlers: { "GET /api/me": { body: meReply({ verified: true, species: "star", yongiName: "별용이", awake: true }) } } });
    await app.session.set("S1");
    app.push.hasAsked.mockResolvedValue(true);
    await renderWithApp(<GateContainer />, app);
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/"));
  });

  it("/me를 못 읽으면 대화 탭에 둔다", async () => {
    const app = createTestApp({ handlers: { "GET /api/me": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } } });
    await app.session.set("S1");
    await renderWithApp(<GateContainer />, app);
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/"));
  });

  it("저장된 세션이 만료됐으면 Start에서 끝나고 대화 탭으로 가지 않는다", async () => {
    const app = createTestApp({ handlers: { "GET /api/me": { status: 401, body: { error: { code: "AUTH_REQUIRED", message: "x" } } } } });
    await app.session.set("expired-token");
    await renderWithApp(<GateContainer />, app);
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/start"));
    expect(app.onAuthRequired).toHaveBeenCalledTimes(1);
    expect(mockRouter.replace).not.toHaveBeenCalledWith("/");
    expect(mockRouter.replace.mock.calls.every((call) => call[0] === "/start")).toBe(true);
  });
});
