import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { createTestApp, FAKE_CHAIN, renderWithApp } from "../../../testing/render";
import { meReply } from "../../../testing/mock-api";
import { createMockPouchi } from "@yongi/pouchi-native/mock";
import { emitRemove, mockRouter, pressAndroidBack, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { LoginContainer } from "./LoginContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(resetRouter);
afterEach(() => useOnlineStore.setState({ online: true }));

function setup(me = meReply()) {
  return createTestApp({
    handlers: {
      "POST /api/auth/pouchi/session": { body: { sessionToken: "S1", user: me.user } },
      "GET /api/me": { body: me },
    },
  });
}

describe("LoginContainer", () => {
  it("뜨자마자 파우치 창을 한 번 열고, 세션을 만들고, 인증 없으면 Verify로 replace", async () => {
    const app = setup();
    await renderWithApp(<LoginContainer />, app);
    expect(screen.getByText("파우치에서 로그인해 주세요")).toBeTruthy();
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/verify"));
    expect(app.pouchi.calls.login).toBe(1);
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/auth/pouchi/session")?.body).toEqual({ kind: "session_handle", value: "mock-login:dev-1" });
    expect(app.session.get()).toBe("S1");
  });

  it("종이 있고 알림을 물었고 용이를 깨웠으면 대화 탭으로", async () => {
    const app = setup(meReply({ verified: true, species: "flower", yongiName: "꽃용이", awake: true }));
    app.push.hasAsked.mockResolvedValue(true);
    await renderWithApp(<LoginContainer />, app);
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/"));
  });

  it("창을 닫으면 화면 그대로, 다시 열기로 다시 한다", async () => {
    const app = setup();
    app.pouchi.queueLogin("cancelled");
    await renderWithApp(<LoginContainer />, app);
    await waitFor(() => expect(app.pouchi.calls.login).toBe(1));
    await act(async () => undefined);
    expect(mockRouter.replace).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "파우치 다시 열기" }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/verify"));
    expect(app.pouchi.calls.login).toBe(2);
  });

  it("서버 검증이 실패하면 화면 그대로 (세션 없음)", async () => {
    const app = setup();
    app.mockApi.on("POST /api/auth/pouchi/session", { status: 401, body: { error: { code: "AUTH_REQUIRED", message: "x" } } });
    await renderWithApp(<LoginContainer />, app);
    await waitFor(() => expect(app.mockApi.count("POST /api/auth/pouchi/session")).toBe(1));
    await act(async () => undefined);
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(app.session.get()).toBeNull();
  });

  it("끊김이면 파우치 다시 열기가 비활성이다", async () => {
    const app = setup();
    app.pouchi.queueLogin("cancelled");
    await renderWithApp(<LoginContainer />, app);
    await waitFor(() => expect(app.pouchi.calls.login).toBe(1));
    await act(async () => useOnlineStore.setState({ online: false }));
    expect(screen.getByRole("button", { name: "파우치 다시 열기" })).toBeDisabled();
    await fireEvent.press(screen.getByRole("button", { name: "파우치 다시 열기" }));
    expect(app.pouchi.calls.login).toBe(1);
  });

  describe("뒤로 = 로그인 취소 후 Start", () => {
    function holdWindow(app: ReturnType<typeof setup>) {
      const held = createMockPouchi({}, true);
      held.configure({ apiUrl: "x", tenantId: "t", returnUrl: "r", chainId: FAKE_CHAIN });
      app.services.pouchi = held;
      return held;
    }

    it("안드로이드 뒤로: 열린 파우치 창을 닫고(logout) Start 쪽으로 돌아간다", async () => {
      const app = setup();
      const held = holdWindow(app);
      await renderWithApp(<LoginContainer />, app);
      await waitFor(() => expect(held.calls.login).toBe(1));
      await act(async () => pressAndroidBack());
      expect(held.calls.logout).toBe(1);
      expect(mockRouter.back).toHaveBeenCalledTimes(1);
      expect(mockRouter.replace).not.toHaveBeenCalled();
    });

    it("iOS 쓸기(GO_BACK)도 같은 취소이고 두 번 눌러도 한 번만 처리한다", async () => {
      const app = setup();
      const held = holdWindow(app);
      await renderWithApp(<LoginContainer />, app);
      await waitFor(() => expect(held.calls.login).toBe(1));
      await act(async () => void emitRemove("GO_BACK"));
      expect(held.calls.logout).toBe(1);
      expect(mockRouter.back).toHaveBeenCalledTimes(1);
      await act(async () => pressAndroidBack());
      expect(held.calls.logout).toBe(1);
    });

    it("나간 뒤에 늦게 온 로그인 결과로는 이동하지 않고 세션도 만들지 않는다", async () => {
      const app = setup();
      const held = holdWindow(app);
      await renderWithApp(<LoginContainer />, app);
      await waitFor(() => expect(held.calls.login).toBe(1));
      await act(async () => pressAndroidBack());
      await act(async () => held.settle());
      await act(async () => undefined);
      expect(app.mockApi.count("POST /api/auth/pouchi/session")).toBe(0);
      expect(mockRouter.replace).not.toHaveBeenCalled();
      expect(app.session.get()).toBeNull();
    });

    it("나간 뒤 서버 세션이 만들어졌으면 지운다", async () => {
      const app = setup();
      app.mockApi.on("POST /api/auth/logout", { status: 204 });
      let release: () => void = () => undefined;
      app.mockApi.on("POST /api/auth/pouchi/session", () => new Promise((resolve) => (release = () => resolve({ body: { sessionToken: "S1", user: meReply().user } }))));
      await renderWithApp(<LoginContainer />, app);
      await waitFor(() => expect(app.mockApi.count("POST /api/auth/pouchi/session")).toBe(1));
      await act(async () => pressAndroidBack());
      await act(async () => release());
      await waitFor(() => expect(app.mockApi.count("POST /api/auth/logout")).toBe(1));
      expect(app.session.get()).toBeNull();
      expect(mockRouter.replace).not.toHaveBeenCalled();
    });
  });
});
