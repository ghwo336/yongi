import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { createTestApp, FAKE_CHAIN, renderWithApp } from "../../../testing/render";
import { meReply } from "../../../testing/mock-api";
import { createMockPouchi } from "@yongi/pouchi-native/mock";
import { emitRemove, mockRouter, pressAndroidBack, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { LoginContainer } from "./LoginContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
});

function setup(me = meReply()) {
  return createTestApp({
    handlers: {
      "POST /api/auth/pouchi/session": { body: { sessionToken: "S1", user: me.user } },
      "GET /api/me": { body: me },
    },
  });
}

describe("LoginContainer", () => {
  it("끊기면 LoginOffline: 검정 띠와 안내, 다시 시도는 파우치 창을 다시 연다 (DR-53)", async () => {
    const app = setup();
    app.pouchi.queueLogin("cancelled");
    await renderWithApp(<LoginContainer />, app);
    await waitFor(() => expect(app.pouchi.calls.login).toBe(1));
    await act(async () => useOnlineStore.setState({ online: false }));
    expect(screen.getByText("연결이 끊겼어요")).toBeTruthy();
    expect(screen.getByRole("header")).toHaveTextContent("연결을 기다리는 중이에요");
    expect(screen.getByText(/인터넷이 돌아오면 파우치 로그인을/)).toBeTruthy();
    expect(screen.queryByText("파우치에서 로그인해 주세요")).toBeNull();
    expect(screen.getByTestId("banner")).toHaveStyle({ backgroundColor: "#1E2320", height: 40 });
    expect(screen.getByText("연결이 끊겼어요")).toHaveStyle({ fontSize: 13 });
    await fireEvent.press(screen.getByRole("button", { name: "다시 시도" }));
    await waitFor(() => expect(app.pouchi.calls.login).toBe(2));
  });

  it("다시 연결되면 원래 로그인 대기 화면으로 돌아온다", async () => {
    const app = setup();
    app.pouchi.queueLogin("cancelled");
    await renderWithApp(<LoginContainer />, app);
    await waitFor(() => expect(app.pouchi.calls.login).toBe(1));
    await act(async () => useOnlineStore.setState({ online: false }));
    await act(async () => useOnlineStore.setState({ online: true }));
    expect(screen.getByText("파우치에서 로그인해 주세요")).toBeTruthy();
    expect(screen.queryByText("연결이 끊겼어요")).toBeNull();
  });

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

    it("서버가 결과를 확인하는 중에는 뒤로를 막는다 (끝나면 그대로 다음 화면으로)", async () => {
      const app = setup();
      let release: () => void = () => undefined;
      app.mockApi.on("POST /api/auth/pouchi/session", () => new Promise((resolve) => (release = () => resolve({ body: { sessionToken: "S1", user: meReply().user } }))));
      await renderWithApp(<LoginContainer />, app);
      await waitFor(() => expect(app.mockApi.count("POST /api/auth/pouchi/session")).toBe(1));
      await act(async () => pressAndroidBack());
      await act(async () => void emitRemove("GO_BACK"));
      expect(mockRouter.back).not.toHaveBeenCalled();
      expect(app.pouchi.calls.logout).toBe(0);
      await act(async () => release());
      await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/verify"));
    });

    describe("나간 뒤에 세션이 닿았을 때 (확인 뒤 me를 읽는 중에 뒤로)", () => {
      async function leaveDuringMe(app: ReturnType<typeof setup>) {
        let releaseMe: () => void = () => undefined;
        app.mockApi.on("GET /api/me", () => new Promise((resolve) => (releaseMe = () => resolve({ body: meReply() }))));
        const seen: (string | undefined)[] = [];
        app.mockApi.on("POST /api/auth/logout", ({ headers }) => {
          seen.push(headers.Authorization);
          return { status: 204 };
        });
        await renderWithApp(<LoginContainer />, app);
        await waitFor(() => expect(app.mockApi.count("GET /api/me")).toBe(1));
        await act(async () => pressAndroidBack());
        return { releaseMe: () => act(async () => releaseMe()), seen };
      }

      it("저장된 세션이 그 세션(A)이면 서버에서 A를 거두고 이 기기 세션을 지운다", async () => {
        const app = setup();
        const { releaseMe, seen } = await leaveDuringMe(app);
        expect(app.session.get()).toBe("S1");
        await releaseMe();
        await waitFor(() => expect(seen).toEqual(["Bearer S1"]));
        await waitFor(() => expect(app.session.get()).toBeNull());
        expect(mockRouter.replace).not.toHaveBeenCalled();
      });

      it("그 사이 새로 로그인한 세션(B)이 있으면 A만 서버에서 거두고 B, 파우치 창, 캐시는 건드리지 않는다", async () => {
        const app = setup();
        const { releaseMe, seen } = await leaveDuringMe(app);
        await app.session.set("S-B");
        const logoutsBefore = app.pouchi.calls.logout;
        await releaseMe();
        await waitFor(() => expect(seen).toEqual(["Bearer S1"]));
        await act(async () => undefined);
        expect(app.session.get()).toBe("S-B");
        expect(app.pouchi.calls.logout).toBe(logoutsBefore);
        expect(app.onAuthRequired).not.toHaveBeenCalled();
      });
    });
  });
});
