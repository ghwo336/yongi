import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { ME } from "../../../testing/chat";
import type { MockHandler } from "../../../testing/mock-api";
import { emitRemove, mockRouter, pressAndroidBack, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { SignContainer } from "../../sign/containers/SignContainer";
import { useSignStore } from "../../sign/sign-store";
import { GrantContainer } from "./GrantContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

const perm = {
  serviceId: "reservation-mock",
  name: "예약 서비스",
  icon: "reserve",
  enabled: false,
  perTxCap: "50000" + "0".repeat(18),
  periodLimit: "150000" + "0".repeat(18),
  windowSec: 604800,
  expiresAtMs: 1,
  used: "0",
  resetAtMs: 1,
  text: { until: "12월 7일까지", used: "0원", limit: "150,000원까지", perTx: "50,000원까지" },
  ratio: 0,
};
const step = (id: string) => ({ next: "sign", step: { sign: { mode: "request", requestId: id, title: "쓸 돈 정하기", expiresAtMs: Date.now() + 600000 }, summary: [{ label: "서비스", value: "예약 서비스", tone: "strong" }, { label: "한 번에", value: "50,000원까지" }] } });

beforeEach(() => {
  resetRouter();
  useSignStore.setState({ current: undefined });
  useOnlineStore.setState({ online: true });
});

/** 실제 앱처럼 서명 정보가 있을 때만 서명 화면이 열려 있다 (닫히면 사라진다) */
function SignHost() {
  const current = useSignStore((store) => store.current);
  return current ? <SignContainer /> : null;
}

function Screen() {
  return (
    <>
      <GrantContainer serviceId="reservation-mock" />
      <SignHost />
    </>
  );
}

async function renderGrant(extra: Record<string, MockHandler> = {}) {
  const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, "GET /api/perms/reservation-mock": { body: perm }, ...extra } });
  const view = await renderWithApp(<Screen />, app, { me: ME });
  mockRouter.back.mockClear(); // 서명 화면은 서명 정보가 없으면 닫으므로, 시험 틀에서는 처음 한 번 불린다 (실제 앱은 서명이 있을 때만 이 화면을 연다)
  return { app, ...view };
}

describe("쓸 돈 정하기 시트 (Grant)", () => {
  it("보드 글: 한마디, 제목(서비스 이름 채움), 설명, 줄 셋(서버 글), 방패 문장, 버튼 둘", async () => {
    await renderGrant();
    await waitFor(() => expect(screen.getByText("꽃용이가 물어봐용")).toBeTruthy());
    await waitFor(() => expect(screen.getByText(/예약 서비스에서 쓸 돈을/)).toBeTruthy());
    expect(screen.getByText(/정해 주세용/)).toBeTruthy();
    for (const text of ["정한 만큼 안에서만 다녀올게용. 다녀오기 전에는 매번 한 번 물어볼게용.", "한 번에", "50,000원까지", "합쳐서", "7일에 150,000원까지", "끝나는 날", "12월 7일까지", "이 약속은 마루 체인이 지켜요. 앱도 서버도 못 넘어요."]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole("button", { name: "서명하고 켜기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "안 할래요" })).toBeTruthy();
  });

  it("서명하고 켜기: prepare(enabled) → sign 화면 → 서명 → complete → 시트까지 닫고 대화로 (진동 impact light)", async () => {
    const { app } = await renderGrant({
      "POST /api/perms/reservation-mock/prepare": { body: step("grant-1") },
      "POST /api/perms/reservation-mock/complete": { body: { perm: { ...perm, enabled: true } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "서명하고 켜기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "서명하고 켜기" }));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/sign"));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/perms/reservation-mock/prepare")?.body).toEqual({ enabled: true, perTxCap: perm.perTxCap, periodLimit: perm.periodLimit, windowSec: perm.windowSec, expiresAtMs: perm.expiresAtMs });
    expect(app.haptics.impactLight).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(app.mockApi.count("POST /api/perms/reservation-mock/complete")).toBe(1));
    expect(app.pouchi.calls.sign).toEqual([{ requestId: "grant-1", title: "쓸 돈 정하기" }]);
    await waitFor(() => expect(mockRouter.dismissAll).toHaveBeenCalled());
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("전체 한 번에 한도가 서비스 기본보다 낮으면 보인 값(줄인 값)으로 보낸다", async () => {
    const low = "30000" + "0".repeat(18);
    const { app } = await renderGrant({
      "GET /api/perms": { body: { global: { perTxLimit: low }, services: [], ended: [], paused: { chain: false, server: false } } },
      "POST /api/perms/reservation-mock/prepare": { body: step("grant-2") },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "서명하고 켜기" })).toBeTruthy());
    await waitFor(() => expect(app.mockApi.count("GET /api/perms")).toBe(1));
    await fireEvent.press(screen.getByRole("button", { name: "서명하고 켜기" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/perms/reservation-mock/prepare")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/perms/reservation-mock/prepare")?.body).toMatchObject({ perTxCap: low });
  });

  it("서명을 취소하면 시트는 그대로 (한 줄 안내 없음)", async () => {
    const { app } = await renderGrant({ "POST /api/perms/reservation-mock/prepare": { body: step("grant-1") } });
    app.pouchi.queueSign("cancelled");
    await waitFor(() => expect(screen.getByRole("button", { name: "서명하고 켜기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "서명하고 켜기" }));
    await waitFor(() => expect(app.pouchi.calls.sign).toHaveLength(1));
    await waitFor(() => expect(useSignStore.getState().current).toBeUndefined());
    expect(mockRouter.dismissAll).not.toHaveBeenCalled();
    expect(app.mockApi.count("POST /api/perms/reservation-mock/complete")).toBe(0);
    expect(screen.queryByText(/파우치에서 취소했어요/)).toBeNull();
    await waitFor(() => expect(screen.getByRole("button", { name: "서명하고 켜기" })).not.toBeDisabled());
  });

  it("안 할래요: 서버 호출 없이 시트만 닫는다", async () => {
    const { app } = await renderGrant();
    await waitFor(() => expect(screen.getByRole("button", { name: "안 할래요" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "안 할래요" }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(app.mockApi.requests.filter((r) => r.key.startsWith("POST"))).toHaveLength(0);
  });

  it("쓸기와 안드로이드 뒤로는 시트를 한 번만 닫는다", async () => {
    await renderGrant();
    await waitFor(() => expect(screen.getByRole("button", { name: "안 할래요" })).toBeTruthy());
    await act(async () => void emitRemove("GO_BACK"));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    mockRouter.back.mockClear();
  });

  it("안드로이드 뒤로도 한 번만", async () => {
    await renderGrant();
    await waitFor(() => expect(screen.getByRole("button", { name: "안 할래요" })).toBeTruthy());
    await act(async () => pressAndroidBack());
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("준비 중에는 끌어 닫기, 뒤로를 막는다 (busy)", async () => {
    let release: () => void = () => undefined;
    await renderGrant({ "POST /api/perms/reservation-mock/prepare": () => new Promise((resolve) => (release = () => resolve({ body: step("g") }))) });
    await waitFor(() => expect(screen.getByRole("button", { name: "서명하고 켜기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "서명하고 켜기" }));
    await act(async () => undefined);
    emitRemove("GO_BACK");
    expect(mockRouter.back).not.toHaveBeenCalled();
    await act(async () => release());
  });

  it("준비 실패는 busy만 풀고 다시 보내지 않는다", async () => {
    const { app } = await renderGrant({ "POST /api/perms/reservation-mock/prepare": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "서명하고 켜기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "서명하고 켜기" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/perms/reservation-mock/prepare")).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "서명하고 켜기" })).not.toBeDisabled());
    expect(app.mockApi.count("POST /api/perms/reservation-mock/prepare")).toBe(1);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("끊김이면 승인만 비활성, 안 할래요는 누를 수 있다", async () => {
    useOnlineStore.setState({ online: false });
    await renderGrant();
    await waitFor(() => expect(screen.getByRole("button", { name: "서명하고 켜기" })).toBeDisabled());
    expect(screen.getByRole("button", { name: "안 할래요" })).not.toBeDisabled();
  });

  it("값 읽기 실패는 시트 틀은 그대로 못 불러왔어요와 다시 시도", async () => {
    await renderGrant({ "GET /api/perms/reservation-mock": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } });
    await waitFor(() => expect(screen.getByText("못 불러왔어요")).toBeTruthy());
    expect(screen.getByText("꽃용이가 물어봐용")).toBeTruthy();
  });

  it("값을 기다리는 동안(300ms 넘게)은 시트 틀 그대로 불러오는 중 점과 글", async () => {
    jest.useFakeTimers();
    try {
      await renderGrant({ "GET /api/perms/reservation-mock": () => new Promise(() => undefined) });
      expect(screen.queryByTestId("sheet-loading")).toBeNull();
      await act(async () => {
        jest.advanceTimersByTime(400);
      });
      expect(screen.getByTestId("sheet-loading")).toBeTruthy();
      expect(screen.getByText("불러오는 중")).toBeTruthy();
      expect(screen.getByText("꽃용이가 물어봐용")).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it("값 읽기 실패의 다시 시도는 누를 때만 다시 읽는다 (자동 재시도 없음)", async () => {
    const { app } = await renderGrant({ "GET /api/perms/reservation-mock": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } });
    await waitFor(() => expect(screen.getByText("못 불러왔어요")).toBeTruthy());
    const before = app.mockApi.count("GET /api/perms/reservation-mock");
    await fireEvent.press(screen.getByRole("button", { name: "다시 시도" }));
    await waitFor(() => expect(app.mockApi.count("GET /api/perms/reservation-mock")).toBe(before + 1));
  });
});
