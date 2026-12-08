import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { ME } from "../../../testing/chat";
import type { MockHandler } from "../../../testing/mock-api";
import { emitRemove, mockRouter, pressAndroidBack, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { ServiceDisconnectSheetContainer } from "./ServiceDisconnectSheetContainer";
import { ServiceListContainer, toGroups } from "./ServiceListContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
});

const row = (id: string, name: string, group: string, patch: Record<string, unknown> = {}) => ({ id, name, desc: name + " 설명", icon: "reserve", group: "schedule", groupLabel: group, connectable: false, connected: true, ...patch });
const list = {
  services: [
    row("google-calendar", "구글 캘린더", "일정과 메일", { connectionId: "c1", disconnect: { title: "구글 캘린더 연결을 끊을까요?", say: "구글 캘린더 연결을 끊었어용. 언제든 다시 켤 수 있어용.", lines: [{ label: "지우는 것", value: "받아 둔 연결 정보" }, { label: "멈추는 것", value: "일정 보고 미리 챙기기" }, { label: "그대로인 것", value: "지난 심부름 기록" }] } }),
    row("gmail", "Gmail", "일정과 메일", { connectable: true, connected: false }),
    row("ktx", "KTX", "교통", { icon: "train" }),
  ],
};

async function renderIt(ui: React.ReactElement, extra: Record<string, MockHandler> = {}) {
  const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, "GET /api/services": { body: list }, ...extra } });
  const view = await renderWithApp(ui, app, { me: ME });
  return { app, ...view };
}

describe("연결된 서비스 (Services)", () => {
  it("묶음은 groupLabel이 같은 행끼리 응답 순서대로", () => {
    expect(toGroups(list.services as never).map((g) => [g.label, g.rows.length])).toEqual([["일정과 메일", 2], ["교통", 1]]);
  });

  it("제목, 설명(조사 붙은 이름), 묶음 제목, 행(연결됨 표시)", async () => {
    await renderIt(<ServiceListContainer />);
    await waitFor(() => expect(screen.getByText("구글 캘린더")).toBeTruthy());
    expect(screen.getByText("연결된 서비스")).toBeTruthy();
    expect(screen.getByText("연결하면 꽃용이가 일정을 보고 먼저 챙기거나, 그 서비스에서 대신 해 줘요.")).toBeTruthy();
    for (const text of ["일정과 메일", "교통", "Gmail", "KTX"]) expect(screen.getByText(text)).toBeTruthy();
  });

  it("끊기 글이 있는 연결된 행만 누르면 시트가 열린다. 연결 버튼은 그리지 않는다(누를 수 없다)", async () => {
    await renderIt(<ServiceListContainer />);
    await waitFor(() => expect(screen.getByText("구글 캘린더")).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: /구글 캘린더/ }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/me/services/disconnect", params: { id: "google-calendar" } });
    expect(screen.queryByRole("button", { name: /^연결$/ })).toBeNull();
    mockRouter.push.mockClear();
    await fireEvent.press(screen.getByText("KTX"));
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("연결 버튼은 구글 캘린더 행만: 누르면 구글 창, 교환 한 번, 목록 다시 읽기. 다른 connectable 행은 누를 수 없다", async () => {
    const disconnected = { services: [row("google-calendar", "구글 캘린더", "일정과 메일", { connectable: true, connected: false }), row("gmail", "Gmail", "일정과 메일", { connectable: true, connected: false })] };
    const { app } = await renderIt(<ServiceListContainer />, {
      "GET /api/services": { body: disconnected },
      "POST /api/connections/google/exchange": { body: { connection: { id: "c1", serviceId: "google-calendar", status: "connected", level: "read" } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "구글 캘린더, 연결" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "Gmail, 연결" }));
    expect(app.google.authorize).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "구글 캘린더, 연결" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/connections/google/exchange")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/connections/google/exchange")?.body).toEqual({ code: "auth-code", codeVerifier: "verifier", redirectUri: "com.googleusercontent.apps.test:/oauthredirect" });
    await waitFor(() => expect(app.mockApi.count("GET /api/services")).toBeGreaterThanOrEqual(2));
  });

  it("창을 닫으면 서버를 부르지 않고, 설정이 없어 실패해도 화면은 그대로 busy만 푼다", async () => {
    const disconnected = { services: [row("google-calendar", "구글 캘린더", "일정과 메일", { connectable: true, connected: false })] };
    const { app } = await renderIt(<ServiceListContainer />, { "GET /api/services": { body: disconnected } });
    await waitFor(() => expect(screen.getByRole("button", { name: "구글 캘린더, 연결" })).toBeTruthy());
    app.google.authorize.mockResolvedValueOnce(null);
    await fireEvent.press(screen.getByRole("button", { name: "구글 캘린더, 연결" }));
    await waitFor(() => expect(app.google.authorize).toHaveBeenCalledTimes(1));
    app.google.authorize.mockRejectedValueOnce(new Error("설정 없음"));
    await waitFor(() => expect(screen.getByRole("button", { name: "구글 캘린더, 연결" })).not.toBeDisabled());
    await fireEvent.press(screen.getByRole("button", { name: "구글 캘린더, 연결" }));
    await waitFor(() => expect(app.google.authorize).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "구글 캘린더, 연결" })).not.toBeDisabled());
    expect(app.mockApi.requests.filter((r) => r.key.startsWith("POST"))).toHaveLength(0);
  });

  it("끊김이면 연결을 누를 수 없다", async () => {
    useOnlineStore.setState({ online: false });
    const disconnected = { services: [row("google-calendar", "구글 캘린더", "일정과 메일", { connectable: true, connected: false })] };
    const { app } = await renderIt(<ServiceListContainer />, { "GET /api/services": { body: disconnected } });
    await waitFor(() => expect(screen.getByRole("button", { name: "구글 캘린더, 연결" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "구글 캘린더, 연결" }));
    expect(app.google.authorize).not.toHaveBeenCalled();
  });

  it("불러오기 실패는 불러오지 못했어요", async () => {
    await renderIt(<ServiceListContainer />, { "GET /api/services": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } });
    await waitFor(() => expect(screen.getByText("불러오지 못했어요")).toBeTruthy());
  });
});

describe("서비스 연결 끊기 시트 (ServiceDisconnect)", () => {
  it("보드 글: 용이 한마디, 제목, 세 줄, 두 버튼", async () => {
    await renderIt(<ServiceDisconnectSheetContainer id="google-calendar" />);
    await waitFor(() => expect(screen.getByText("구글 캘린더 연결을 끊을까요?")).toBeTruthy());
    for (const text of ["구글 캘린더 연결을 끊었어용. 언제든 다시 켤 수 있어용.", "지우는 것", "받아 둔 연결 정보", "멈추는 것", "일정 보고 미리 챙기기", "그대로인 것", "지난 심부름 기록"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole("button", { name: "연결 끊기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "그대로 둘래" })).toBeTruthy();
  });

  it("연결 끊기: DELETE /connections/:id 뒤 목록을 다시 읽고 한 번만 닫는다 (진동 없음)", async () => {
    const { app } = await renderIt(<ServiceDisconnectSheetContainer id="google-calendar" />, { "DELETE /api/connections/c1": { status: 204 } });
    await waitFor(() => expect(screen.getByRole("button", { name: "연결 끊기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "연결 끊기" }));
    await fireEvent.press(screen.getByRole("button", { name: "연결 끊기" }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(app.mockApi.count("DELETE /api/connections/c1")).toBe(1);
    expect(app.haptics.impactLight).not.toHaveBeenCalled();
  });

  it("실패는 시트 그대로 busy만 풀고 다시 보내지 않는다", async () => {
    const { app } = await renderIt(<ServiceDisconnectSheetContainer id="google-calendar" />, { "DELETE /api/connections/c1": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "연결 끊기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "연결 끊기" }));
    await waitFor(() => expect(app.mockApi.count("DELETE /api/connections/c1")).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "연결 끊기" })).not.toBeDisabled());
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("그대로 둘래, 쓸기, 안드로이드 뒤로는 서버 호출 없이 한 번씩 닫는다", async () => {
    const { app } = await renderIt(<ServiceDisconnectSheetContainer id="google-calendar" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "그대로 둘래" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "그대로 둘래" }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(app.mockApi.requests.filter((r) => r.key.startsWith("DELETE"))).toHaveLength(0);
  });

  it("쓸기로 한 번 닫는다", async () => {
    await renderIt(<ServiceDisconnectSheetContainer id="google-calendar" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "연결 끊기" })).toBeTruthy());
    await act(async () => void emitRemove("GO_BACK"));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("안드로이드 뒤로로 한 번 닫는다", async () => {
    await renderIt(<ServiceDisconnectSheetContainer id="google-calendar" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "연결 끊기" })).toBeTruthy());
    await act(async () => pressAndroidBack());
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("끊김이면 연결 끊기는 비활성", async () => {
    useOnlineStore.setState({ online: false });
    await renderIt(<ServiceDisconnectSheetContainer id="google-calendar" />);
    await waitFor(() => expect(screen.getByRole("button", { name: "연결 끊기" })).toBeDisabled());
  });
});
