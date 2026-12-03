import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { meKey } from "../../me/hooks/use-me";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { meReply } from "../../../testing/mock-api";
import { emitRemove, pressAndroidBack, focus, mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { VerifyContainer } from "./VerifyContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(resetRouter);
afterEach(() => useOnlineStore.setState({ online: true }));

function setup() {
  const app = createTestApp({
    handlers: {
      "POST /api/identity/start": { body: { url: "https://kakao.example/auth" } },
      "POST /api/identity/complete": { body: { identity: { verified: true } } },
      "PATCH /api/me": { body: { user: meReply({ verifyDeferred: true }).user } },
      "POST /api/auth/logout": { status: 204 },
      "GET /api/me": { body: meReply() },
    },
  });
  return app;
}

async function renderVerify(app = setup(), stacked = false) {
  const view = await renderWithApp(<VerifyContainer stacked={stacked} />, app, { me: meReply() });
  return { app, ...view };
}

describe("VerifyContainer", () => {
  it("시안 글 (한마디, 제목, 설명, 목록 셋, 버튼 둘)", async () => {
    await renderVerify();
    expect(screen.getByText("한 번만 하면 돼용")).toBeTruthy();
    expect(screen.getByText("본인 인증을 해 주세요")).toBeTruthy();
    expect(screen.getByText("인증했다는 결과만 마루 체인에 남아요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "카카오로 인증하기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "나중에" })).toBeTruthy();
  });

  it("끊김이면 인증하기와 나중에 비활성, 눌러도 서버를 부르지 않는다", async () => {
    useOnlineStore.setState({ online: false });
    const { app } = await renderVerify();
    expect(screen.getByRole("button", { name: "카카오로 인증하기" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "나중에" })).toBeDisabled();
    await fireEvent.press(screen.getByRole("button", { name: "카카오로 인증하기" }));
    await act(async () => undefined);
    expect(app.mockApi.count("POST /api/identity/start")).toBe(0);
  });

  it("카카오로 인증하기: start, 인증 창, complete 뒤 다음 단계(Pick)로", async () => {
    const { app, queryClient } = await renderVerify();
    app.push.hasAsked.mockResolvedValue(false);
    await fireEvent.press(screen.getByRole("button", { name: "카카오로 인증하기" }));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/pick"));
    expect(app.identity.open).toHaveBeenCalledWith("https://kakao.example/auth");
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/identity/complete")?.body).toEqual({ result: { code: "ok" } });
    expect(queryClient.getQueryData<ReturnType<typeof meReply>>(meKey)?.identity.verified).toBe(true);
  });

  it("인증 창을 못 열거나 닫으면 화면 그대로", async () => {
    const { app } = await renderVerify();
    app.identity.open.mockResolvedValueOnce(null);
    await fireEvent.press(screen.getByRole("button", { name: "카카오로 인증하기" }));
    await waitFor(() => expect(app.identity.open).toHaveBeenCalled());
    app.identity.open.mockRejectedValueOnce(new Error("Q-11"));
    await fireEvent.press(screen.getByRole("button", { name: "카카오로 인증하기" }));
    await waitFor(() => expect(app.identity.open).toHaveBeenCalledTimes(2));
    await act(async () => undefined);
    expect(app.mockApi.count("POST /api/identity/complete")).toBe(0);
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("나중에: verifyDeferred를 저장하고 다음 단계로", async () => {
    const { app, queryClient } = await renderVerify();
    app.mockApi.on("PATCH /api/me", { body: { user: meReply({ verifyDeferred: true }).user } });
    await fireEvent.press(screen.getByRole("button", { name: "나중에" }));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/pick"));
    expect(app.mockApi.requests.find((r) => r.key === "PATCH /api/me")?.body).toEqual({ verifyDeferred: true });
    expect(queryClient.getQueryData<ReturnType<typeof meReply>>(meKey)?.user.verifyDeferred).toBe(true);
  });

  it("뒤로: 로그아웃(서버, 파우치, 세션 지움) 뒤 Start로", async () => {
    const { app } = await renderVerify();
    await app.session.set("S1");
    await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/start"));
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(1);
    expect(app.pouchi.calls.logout).toBe(1);
    expect(app.session.get()).toBeNull();
  });

  it("하나가 진행 중이면 나머지 버튼은 눌러도 아무 일 없다", async () => {
    const { app } = await renderVerify();
    let release: () => void = () => undefined;
    app.mockApi.on("POST /api/identity/start", () => new Promise((resolve) => (release = () => resolve({ body: { url: "u" } }))));
    await fireEvent.press(screen.getByRole("button", { name: "카카오로 인증하기" }));
    await fireEvent.press(screen.getByRole("button", { name: "나중에" }));
    await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
    expect(app.mockApi.count("PATCH /api/me")).toBe(0);
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(0);
    await act(async () => release());
  });

  it("안드로이드 뒤로와 iOS 쓸기도 로그아웃 후 Start", async () => {
    const { app } = await renderVerify();
    // 바깥에서 온 다른 동작은 로그아웃 없이 이어서 한다
    const other = emitRemove("REPLACE");
    expect(other.blocked).toBe(true);
    expect(other.repeat).toHaveBeenCalled();
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(0);
    await act(async () => void emitRemove("POP"));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/start"));
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(1);
    // 스스로 떠난 뒤에는 막지 않는다
    expect(emitRemove("REPLACE").blocked).toBe(false);
  });

  it("안드로이드 뒤로 버튼", async () => {
    const { app } = await renderVerify();
    await act(async () => pressAndroidBack());
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/start"));
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(1);
  });

  it("Pick 같은 다음 화면이 앞에 있으면 안드로이드 뒤로가 로그아웃하지 않는다 (화면이 앞에 있을 때만)", async () => {
    focus.focused = false;
    const { app } = await renderVerify();
    await act(async () => pressAndroidBack());
    await act(async () => undefined);
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(0);
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  describe("쌓이는 verify-identity (stacked)", () => {
    it("나중에 버튼이 없고 시안 글은 그대로", async () => {
      await renderVerify(setup(), true);
      expect(screen.getByText("본인 인증을 해 주세요")).toBeTruthy();
      expect(screen.getByRole("button", { name: "카카오로 인증하기" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "나중에" })).toBeNull();
    });

    it("인증이 끝나면 다음 단계가 아니라 router.back()", async () => {
      const { app, queryClient } = await renderVerify(setup(), true);
      await fireEvent.press(screen.getByRole("button", { name: "카카오로 인증하기" }));
      await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
      expect(app.mockApi.count("POST /api/identity/complete")).toBe(1);
      expect(queryClient.getQueryData<ReturnType<typeof meReply>>(meKey)?.identity.verified).toBe(true);
      expect(mockRouter.push).not.toHaveBeenCalled();
      expect(mockRouter.replace).not.toHaveBeenCalled();
    });

    it("start 응답이 오기 전에 뒤로 나갔으면 늦게 와도 인증 창을 열지 않고 back을 다시 부르지 않는다", async () => {
      const { app } = await renderVerify(setup(), true);
      let release: () => void = () => undefined;
      app.mockApi.on("POST /api/identity/start", () => new Promise((resolve) => (release = () => resolve({ body: { url: "u" } }))));
      await fireEvent.press(screen.getByRole("button", { name: "카카오로 인증하기" }));
      await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
      expect(mockRouter.back).toHaveBeenCalledTimes(1);
      await act(async () => release());
      await act(async () => undefined);
      expect(app.identity.open).not.toHaveBeenCalled();
      expect(mockRouter.back).toHaveBeenCalledTimes(1);
    });

    it("인증 창에 다녀오는 동안 뒤로 나갔으면 complete 뒤 back을 다시 부르지 않는다", async () => {
      const { app } = await renderVerify(setup(), true);
      let finish: (value: Record<string, string> | null) => void = () => undefined;
      app.identity.open.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
      await fireEvent.press(screen.getByRole("button", { name: "카카오로 인증하기" }));
      await waitFor(() => expect(app.identity.open).toHaveBeenCalled());
      await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
      await act(async () => finish({ code: "ok" }));
      await act(async () => undefined);
      expect(mockRouter.back).toHaveBeenCalledTimes(1);
    });

    it("뒤로(머리, 안드로이드, 쓸기)는 로그아웃 없이 router.back() 한 번", async () => {
      const { app } = await renderVerify(setup(), true);
      await act(async () => pressAndroidBack());
      expect(emitRemove("POP").blocked).toBe(false); // 쓸기, 안드로이드 뒤로는 막지 않는다 (기본 동작)
      await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
      await fireEvent.press(screen.getByRole("button", { name: "뒤로" })); // 두 번 눌러도 한 번
      expect(mockRouter.back).toHaveBeenCalledTimes(1);
      expect(app.mockApi.count("POST /api/auth/logout")).toBe(0);
      expect(app.pouchi.calls.logout).toBe(0);
    });

    it("인증 진행 중이어도 뒤로 갈 수 있다 (로그아웃 없음)", async () => {
      const { app } = await renderVerify(setup(), true);
      let release: () => void = () => undefined;
      app.mockApi.on("POST /api/identity/start", () => new Promise((resolve) => (release = () => resolve({ body: { url: "u" } }))));
      await fireEvent.press(screen.getByRole("button", { name: "카카오로 인증하기" }));
      await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
      expect(mockRouter.back).toHaveBeenCalledTimes(1);
      expect(app.mockApi.count("POST /api/auth/logout")).toBe(0);
      await act(async () => release());
    });
  });
});
