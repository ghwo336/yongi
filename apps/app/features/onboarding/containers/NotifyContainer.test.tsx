import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { meReply } from "../../../testing/mock-api";
import { act } from "@testing-library/react-native";
import { emitRemove, pressAndroidBack, mockRouter, resetRouter } from "../../../testing/router";
import { NotifyContainer } from "./NotifyContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(resetRouter);

async function renderNotify(me = meReply({ verified: true, species: "flower", yongiName: "꽃용이" })) {
  const app = createTestApp({ handlers: { "GET /api/me": { body: me }, "POST /api/push/token": { status: 204 } } });
  await renderWithApp(<NotifyContainer />, app, { me });
  return app;
}

describe("NotifyContainer", () => {
  it("시안 글", async () => {
    await renderNotify();
    expect(screen.getByText("다녀오면 알려 드릴까용?")).toBeTruthy();
    expect(screen.getByText("한도를 넘어서 물어볼 때")).toBeTruthy();
  });

  it("알림 켜기: 허락이면 토큰을 보내고 Wake로 replace", async () => {
    const app = await renderNotify();
    await fireEvent.press(screen.getByRole("button", { name: "알림 켜기" }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/wake"));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/push/token")?.body).toEqual({ token: "push-token", platform: "ios" });
  });

  it("OS에서 거절하면 토큰 없이 같이 넘어간다", async () => {
    const app = await renderNotify();
    app.push.requestPermission.mockResolvedValue({ granted: false, platform: "ios" });
    await fireEvent.press(screen.getByRole("button", { name: "알림 켜기" }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/wake"));
    expect(app.mockApi.count("POST /api/push/token")).toBe(0);
  });

  it("토큰 등록이 실패해도 넘어간다", async () => {
    const app = await renderNotify();
    app.mockApi.on("POST /api/push/token", { status: 500, body: { error: { code: "INTERNAL", message: "x" } } });
    await fireEvent.press(screen.getByRole("button", { name: "알림 켜기" }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/wake"));
  });

  it("나중에: OS 창 없이 다음으로 (이미 깨웠으면 대화 탭)", async () => {
    const app = await renderNotify(meReply({ verified: true, species: "flower", yongiName: "꽃용이", awake: true }));
    await fireEvent.press(screen.getByRole("button", { name: "나중에" }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/"));
    expect(app.push.requestPermission).not.toHaveBeenCalled();
  });

  it("안드로이드 뒤로, iOS 쓸기는 나중에와 같다 (OS 창 없이 다음으로)", async () => {
    const app = await renderNotify(meReply({ verified: true, species: "flower", yongiName: "꽃용이", awake: true }));
    await act(async () => void emitRemove("GO_BACK"));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/"));
    await act(async () => pressAndroidBack());
    expect(app.push.requestPermission).not.toHaveBeenCalled();
    expect(mockRouter.dismissAll).toHaveBeenCalled();
    expect(emitRemove("REPLACE").blocked).toBe(false);
  });
});
