import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { meReply } from "../../../testing/mock-api";
import { act } from "@testing-library/react-native";
import { emitRemove, pressAndroidBack, mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { PickContainer } from "./PickContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(resetRouter);
afterEach(() => useOnlineStore.setState({ online: true }));

async function renderPick(me = meReply({ verified: true })) {
  const app = createTestApp({
    handlers: {
      "GET /api/me": { body: me },
      "PATCH /api/me": ({ body }) => {
        const patch = body as { species: "flower"; yongiName: string };
        return { body: { user: { ...me.user, species: patch.species, yongiName: patch.yongiName } } };
      },
    },
  });
  const view = await renderWithApp(<PickContainer />, app, { me });
  return { app, ...view };
}

describe("PickContainer", () => {
  it("처음 값은 꽃용이, 이름 칸에 '꽃용이', 뒤로 있음", async () => {
    await renderPick();
    expect(screen.getByText("같이 다닐 용이를", { exact: false })).toBeTruthy();
    expect(screen.getByDisplayValue("꽃용이")).toBeTruthy();
    expect(screen.getByRole("button", { name: "뒤로" })).toBeTruthy();
  });

  it("게이트로 바로 오면(뒤로 없음) 뒤로 버튼을 그리지 않는다 (PickGate)", async () => {
    mockRouter.canGoBack.mockReturnValue(false);
    await renderPick();
    expect(screen.queryByRole("button", { name: "뒤로" })).toBeNull();
  });

  it("이름을 안 고쳤으면 종을 바꿀 때 이름이 따라가고, 고친 뒤에는 따라가지 않는다", async () => {
    await renderPick();
    await fireEvent.press(screen.getByRole("radio", { name: /물용이/ }));
    expect(screen.getByDisplayValue("물용이")).toBeTruthy();
    await fireEvent.changeText(screen.getByDisplayValue("물용이"), "내 용이");
    await fireEvent.press(screen.getByRole("radio", { name: /별용이/ }));
    expect(screen.getByDisplayValue("내 용이")).toBeTruthy();
  });

  it("이름이 비면 저장 버튼 비활성", async () => {
    await renderPick();
    await fireEvent.changeText(screen.getByDisplayValue("꽃용이"), "   ");
    await fireEvent.press(screen.getByRole("button", { name: "이 용이로 할게요" }));
    expect(screen.getByRole("button", { name: "이 용이로 할게요" })).toBeDisabled();
  });

  it("저장: PATCH /me 뒤 다음(Notify)으로 쌓는다", async () => {
    const { app } = await renderPick();
    app.push.hasAsked.mockResolvedValue(false);
    await fireEvent.press(screen.getByRole("radio", { name: /물용이/ }));
    await fireEvent.press(screen.getByRole("button", { name: "이 용이로 할게요" }));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/notify"));
    expect(app.mockApi.requests.find((r) => r.key === "PATCH /api/me")?.body).toEqual({ species: "water", yongiName: "물용이" });
  });

  it("이름을 서버가 거절하면 칸 아래에 서버 글, 화면 그대로", async () => {
    const { app } = await renderPick();
    app.mockApi.on("PATCH /api/me", { status: 400, body: { error: { code: "VALIDATION", message: "이름은 열 글자까지예요", field: "yongiName" } } });
    await fireEvent.press(screen.getByRole("button", { name: "이 용이로 할게요" }));
    await waitFor(() => expect(screen.getByText("이름은 열 글자까지예요")).toBeTruthy());
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("PickGate(뒤로 없음)에서는 안드로이드 뒤로와 쓸기를 무시한다. 로그아웃도 하지 않는다", async () => {
    mockRouter.canGoBack.mockReturnValue(false);
    const { app } = await renderPick();
    await act(async () => pressAndroidBack());
    await act(async () => undefined);
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(0);
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(emitRemove("GO_BACK").blocked).toBe(true);
  });

  it("Pick(뒤로 있음)에서는 뒤로를 가로채지 않는다", async () => {
    await renderPick();
    expect(emitRemove("GO_BACK").blocked).toBe(false);
  });

  it("끊김이면 저장 버튼 비활성 (누르는 종 카드와 이름은 그대로 바꿀 수 있다)", async () => {
    useOnlineStore.setState({ online: false });
    const { app } = await renderPick();
    expect(screen.getByRole("button", { name: "이 용이로 할게요" })).toBeDisabled();
    await act(async () => undefined);
    expect(app.mockApi.count("PATCH /api/me")).toBe(0);
  });
});
