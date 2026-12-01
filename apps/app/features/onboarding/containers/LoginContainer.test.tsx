import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { meReply } from "../../../testing/mock-api";
import { mockRouter, resetRouter } from "../../../testing/router";
import { LoginContainer } from "./LoginContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(resetRouter);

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
});
