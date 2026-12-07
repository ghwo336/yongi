import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { AppState } from "react-native";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { ME } from "../../../testing/chat";
import type { MockHandler } from "../../../testing/mock-api";
import { mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { AlertsContainer } from "./AlertsContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
});

const settings = { storeAccepted: true, done: true, failed: true, subscriptionReminder: false, quietHours: { startMin: 1320, endMin: 480 } };

async function renderAlerts(handlers: Record<string, MockHandler> = {}, granted = true) {
  const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, "GET /api/notifications/settings": { body: settings }, ...handlers } });
  app.push.isGranted.mockResolvedValue(granted);
  const view = await renderWithApp(<AlertsContainer />, app, { me: ME });
  await act(async () => undefined); // 기기 권한 읽기가 끝나 상태가 들어온 뒤에 시험이 시작되게 (act 밖 갱신 경고 방지)
  return { app, ...view };
}

describe("알림 설정 (Alerts)", () => {
  it("보드 글: 네 줄(제목, 설명, 켬 끔), 안내 한 줄(조사 붙은 이름). 한도 질문 줄은 없다", async () => {
    await renderAlerts();
    await waitFor(() => expect(screen.getByText("가게가 받았을 때")).toBeTruthy());
    expect(screen.getByText("꽃용이가 보내는 알림")).toBeTruthy();
    for (const text of ["예약 확인, 주문 접수", "다녀왔을 때", "결과와 영수증", "못 갔을 때", "이유와 할 수 있는 것", "정기 결제 하루 전", "커피 구독 같은 것", "한도를 넘어서 물어볼 때는 알림을 끌 수 없어요. 꽃용이가 답을 기다려야 하거든용."]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getAllByRole("switch")).toHaveLength(4);
    expect(screen.getByRole("switch", { name: /정기 결제 하루 전/ })).not.toBeChecked();
    expect(screen.queryByText("설정 열기")).toBeNull();
  });

  it("스위치는 바로 바뀌고(낙관적) PATCH { 키: 값 }, 진동 selection", async () => {
    const { app } = await renderAlerts({ "PATCH /api/notifications/settings": { body: { ...settings, subscriptionReminder: true } } });
    await waitFor(() => expect(screen.getByRole("switch", { name: /정기 결제 하루 전/ })).toBeTruthy());
    await fireEvent.press(screen.getByRole("switch", { name: /정기 결제 하루 전/ }));
    await waitFor(() => expect(screen.getByRole("switch", { name: /정기 결제 하루 전/ })).toBeChecked()); // 캐시 알림은 다음 틱
    await waitFor(() => expect(app.mockApi.count("PATCH /api/notifications/settings")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "PATCH /api/notifications/settings")?.body).toEqual({ subscriptionReminder: true });
    expect(app.haptics.selection).toHaveBeenCalledTimes(1);
  });

  it("저장 실패는 원래 값으로 되돌린다 (글 없음)", async () => {
    const { app } = await renderAlerts({ "PATCH /api/notifications/settings": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } });
    await waitFor(() => expect(screen.getByRole("switch", { name: /다녀왔을 때/ })).toBeTruthy());
    await fireEvent.press(screen.getByRole("switch", { name: /다녀왔을 때/ }));
    await waitFor(() => expect(app.mockApi.count("PATCH /api/notifications/settings")).toBe(1));
    await waitFor(() => expect(screen.getByRole("switch", { name: /다녀왔을 때/ })).toBeChecked());
  });

  it("한 줄이 실패해도 그 사이 바꾼 다른 줄은 그대로 둔다 (실패한 줄만 되돌림)", async () => {
    const { app } = await renderAlerts({
      "PATCH /api/notifications/settings": ({ body }) => ((body as { done?: boolean }).done !== undefined ? { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } : { body: settings }),
    });
    await waitFor(() => expect(screen.getByRole("switch", { name: /다녀왔을 때/ })).toBeTruthy());
    await fireEvent.press(screen.getByRole("switch", { name: /다녀왔을 때/ })); // 실패할 줄
    await fireEvent.press(screen.getByRole("switch", { name: /못 갔을 때/ })); // 성공할 줄
    await waitFor(() => expect(app.mockApi.count("PATCH /api/notifications/settings")).toBe(2));
    await waitFor(() => expect(screen.getByRole("switch", { name: /다녀왔을 때/ })).toBeChecked());
    await waitFor(() => expect(screen.getByRole("switch", { name: /못 갔을 때/ })).not.toBeChecked());
  });

  it("같은 줄을 빨리 두 번 누르면 진행 중이 끝난 뒤 마지막 값만 한 번 더", async () => {
    const release: (() => void)[] = [];
    const { app } = await renderAlerts({ "PATCH /api/notifications/settings": () => new Promise((resolve) => release.push(() => resolve({ body: settings }))) });
    await waitFor(() => expect(screen.getByRole("switch", { name: /다녀왔을 때/ })).toBeTruthy());
    await fireEvent.press(screen.getByRole("switch", { name: /다녀왔을 때/ })); // 끔
    await waitFor(() => expect(screen.getByRole("switch", { name: /다녀왔을 때/ })).not.toBeChecked()); // 캐시 알림이 그려진 뒤의 다음 누름
    await fireEvent.press(screen.getByRole("switch", { name: /다녀왔을 때/ })); // 켬
    await waitFor(() => expect(release).toHaveLength(1));
    expect(app.mockApi.count("PATCH /api/notifications/settings")).toBe(1);
    await act(async () => release[0]?.());
    await waitFor(() => expect(release).toHaveLength(2)); // 마지막 값(켬)이 한 번 더 (처음과 같아 보낼 일이 없으면 보내지 않는다)
  });

  it("끊김이면 스위치는 비활성 (PATCH를 보내지 않는다)", async () => {
    useOnlineStore.setState({ online: false });
    const { app } = await renderAlerts();
    await waitFor(() => expect(screen.getByRole("switch", { name: /다녀왔을 때/ })).toBeDisabled());
    expect(app.mockApi.requests.filter((r) => r.key.startsWith("PATCH"))).toHaveLength(0);
  });

  it("뒤로", async () => {
    await renderAlerts();
    await waitFor(() => expect(screen.getByRole("button", { name: "뒤로" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });
});

describe("알림 설정, 기기 알림 꺼짐 (AlertsOff)", () => {
  it("안내와 설정 열기, 스위치는 값은 보이되 비활성", async () => {
    const { app } = await renderAlerts({}, false);
    await waitFor(() => expect(screen.getByText("기기 설정에서 알림이 꺼져 있어요")).toBeTruthy());
    expect(screen.getByRole("switch", { name: /가게가 받았을 때/ })).toBeDisabled();
    expect(screen.getByRole("switch", { name: /가게가 받았을 때/ })).toBeChecked();
    app.push.hasAsked.mockResolvedValue(true);
    await fireEvent.press(screen.getByRole("button", { name: "설정 열기" }));
    await waitFor(() => expect(app.push.openSettings).toHaveBeenCalledTimes(1));
  });

  it("아직 묻지 않았으면 설정 열기가 OS 권한 창을 먼저 띄우고 허락이면 토큰을 등록한다", async () => {
    const { app } = await renderAlerts({ "POST /api/push/token": { status: 204 } }, false);
    await waitFor(() => expect(screen.getByRole("button", { name: "설정 열기" })).toBeTruthy());
    app.push.hasAsked.mockResolvedValue(false);
    await fireEvent.press(screen.getByRole("button", { name: "설정 열기" }));
    await waitFor(() => expect(app.push.requestPermission).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(app.mockApi.count("POST /api/push/token")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/push/token")?.body).toEqual({ token: "push-token", platform: "ios" });
    expect(app.push.openSettings).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText("기기 설정에서 알림이 꺼져 있어요")).toBeNull());
  });

  it("처음부터 켜져 있으면 앞으로 올 때 토큰을 다시 등록하지 않는다 (꺼져 있다 처음 켜졌을 때만)", async () => {
    let change: ((state: string) => void) | undefined;
    jest.spyOn(AppState, "addEventListener").mockImplementation((_name, listener) => {
      change = listener as (state: string) => void;
      return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
    });
    const { app } = await renderAlerts({ "POST /api/push/token": { status: 204 } }, true);
    await waitFor(() => expect(screen.getByText("가게가 받았을 때")).toBeTruthy());
    await act(async () => change?.("active"));
    await act(async () => change?.("active"));
    expect(app.mockApi.count("POST /api/push/token")).toBe(0);
  });

  it("설정에서 켜고 앱으로 돌아오면 모양이 바뀌고 토큰을 등록한다", async () => {
    let change: ((state: string) => void) | undefined;
    jest.spyOn(AppState, "addEventListener").mockImplementation((_name, listener) => {
      change = listener as (state: string) => void;
      return { remove: () => undefined } as ReturnType<typeof AppState.addEventListener>;
    });
    const { app } = await renderAlerts({ "POST /api/push/token": { status: 204 } }, false);
    await waitFor(() => expect(screen.getByText("기기 설정에서 알림이 꺼져 있어요")).toBeTruthy());
    app.push.isGranted.mockResolvedValue(true);
    await act(async () => change?.("active"));
    await waitFor(() => expect(screen.queryByText("기기 설정에서 알림이 꺼져 있어요")).toBeNull());
    await waitFor(() => expect(app.mockApi.count("POST /api/push/token")).toBe(1));
  });
});
