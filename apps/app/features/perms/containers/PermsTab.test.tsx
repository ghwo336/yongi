import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { ME } from "../../../testing/chat";
import type { MockHandler } from "../../../testing/mock-api";
import { ScrollView } from "react-native";
import { emitTabRepress } from "../../layout/tab-press";
import { mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { useSignStore } from "../../sign/sign-store";
import { SignContainer } from "../../sign/containers/SignContainer";
import { PermsTabContainer } from "./PermsTabContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(() => {
  resetRouter();
  useSignStore.setState({ current: undefined });
  useOnlineStore.setState({ online: true });
});

const perm = (serviceId: string, name: string, patch: Record<string, unknown> = {}) => ({
  serviceId,
  name,
  icon: "reserve",
  enabled: true,
  perTxCap: "0",
  periodLimit: "0",
  windowSec: 604800,
  expiresAtMs: 1,
  used: "0",
  resetAtMs: 1,
  text: { until: "12월 7일까지", used: "20,000원 씀", limit: "150,000원까지", perTx: "5만 원", memo: "한 번에 5만 원까지" },
  ratio: 0.13,
  ...patch,
});
const view = (patch: Record<string, unknown> = {}) => ({
  global: { perTxLimit: "0" },
  services: [perm("reservation-mock", "예약 서비스"), perm("order-mock", "주문 서비스", { icon: "order", text: { until: "12월 5일까지", used: "9,500원 씀", limit: "100,000원까지", perTx: "3만 원", memo: "한 번에 3만 원까지" }, ratio: 0.1 })],
  ended: [perm("shopping-mock", "쇼핑 서비스", { text: { until: "", used: "", limit: "", perTx: "", ended: "쇼핑 서비스, 11월 28일에 끝남" } })],
  paused: { chain: false, server: false },
  ...patch,
});
const sign = { sign: { mode: "request", requestId: "s1", title: "t", expiresAtMs: Date.now() + 600000 }, summary: [{ label: "서비스", value: "예약 서비스" }] };

async function renderPerms(body: unknown, extra: Record<string, MockHandler> = {}) {
  const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, "GET /api/perms": { body }, ...extra } });
  const rendered = await renderWithApp(<PermsTabContainer />, app, { me: ME });
  return { app, ...rendered };
}

describe("내 권한 탭 (Perms)", () => {
  it("보드 글: 제목, 설명(조사 붙은 이름), 카드 줄, 사용 막대, 끝난 서비스, 방패 문장", async () => {
    await renderPerms(view());
    await waitFor(() => expect(screen.getByText("예약 서비스")).toBeTruthy());
    expect(screen.getByText("내 권한")).toBeTruthy();
    expect(screen.getByText("서비스마다 꽃용이가 쓸 수 있는 돈이에요.")).toBeTruthy();
    for (const text of ["12월 7일까지", "20,000원 씀", "150,000원까지", "한 번에 5만 원까지", "주문 서비스", "9,500원 씀", "쇼핑 서비스, 11월 28일에 끝남", "다시 받기", "끄거나 바꾸면 파우치에서 한 번 승인해요. 끝나는 날이 지나면 저절로 멈춰요."]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getAllByTestId("usage-bar")).toHaveLength(2);
    expect(screen.getByRole("switch", { name: "예약 서비스 권한" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "모두 멈추기" })).toBeTruthy();
  });

  it("내 권한 탭을 다시 누르면 맨 위로 스크롤한다", async () => {
    const spy = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined);
    await renderPerms(view());
    await waitFor(() => expect(screen.getByRole("switch", { name: "예약 서비스 권한" })).toBeTruthy());
    emitTabRepress("me");
    expect(spy).not.toHaveBeenCalled();
    emitTabRepress("perms");
    expect(spy).toHaveBeenCalledWith({ y: 0, animated: true });
    spy.mockRestore();
  });

  it("스위치: prepare { enabled } 뒤 서명 화면 (complete는 perms 경로). 값은 먼저 바꾸지 않는다 (누른 순간 진동 없음)", async () => {
    const { app } = await renderPerms(view(), { "POST /api/perms/reservation-mock/prepare": { body: { next: "sign", step: sign } } });
    await waitFor(() => expect(screen.getByRole("switch", { name: "예약 서비스 권한" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("switch", { name: "예약 서비스 권한" }));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/sign"));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/perms/reservation-mock/prepare")?.body).toEqual({ enabled: false });
    expect(useSignStore.getState().current?.complete).toEqual({ kind: "perms", serviceId: "reservation-mock", enabledBefore: true });
    expect(app.haptics.impactLight).not.toHaveBeenCalled(); // 누른 순간에는 진동하지 않는다 (판정 때 선택 진동)
  });

  it("켜려는데 한도가 없으면(next grant) 쓸 돈 정하기 시트로", async () => {
    await renderPerms(view(), { "POST /api/perms/order-mock/prepare": { body: { next: "grant" } } });
    await waitFor(() => expect(screen.getByRole("switch", { name: "주문 서비스 권한" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("switch", { name: "주문 서비스 권한" }));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/grant/[serviceId]", params: { serviceId: "order-mock" } }));
  });

  it("prepare 실패는 화면 그대로 (다시 보내지 않는다)", async () => {
    const { app } = await renderPerms(view(), { "POST /api/perms/reservation-mock/prepare": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } });
    await waitFor(() => expect(screen.getByRole("switch", { name: "예약 서비스 권한" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("switch", { name: "예약 서비스 권한" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/perms/reservation-mock/prepare")).toBe(1));
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("모두 멈추기: pause/prepare { paused: true } 뒤 서명 화면 (pause 경로)", async () => {
    const { app } = await renderPerms(view(), { "POST /api/perms/pause/prepare": { body: sign } });
    await waitFor(() => expect(screen.getByRole("button", { name: "모두 멈추기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "모두 멈추기" }));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/sign"));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/perms/pause/prepare")?.body).toEqual({ paused: true });
    expect(useSignStore.getState().current?.complete).toEqual({ kind: "pause" });
  });

  it("다시 받기는 쓸 돈 정하기 시트로, 끊김이면 서버를 부르는 것은 비활성", async () => {
    await renderPerms(view());
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 받기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다시 받기" }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/grant/[serviceId]", params: { serviceId: "shopping-mock" } });
  });

  it("끊김이면 모두 멈추기와 스위치는 아무 일도 하지 않는다", async () => {
    useOnlineStore.setState({ online: false });
    const { app } = await renderPerms(view());
    await waitFor(() => expect(screen.getByRole("button", { name: "모두 멈추기" })).toBeDisabled());
    await fireEvent.press(screen.getByRole("switch", { name: "예약 서비스 권한" }));
    expect(app.mockApi.requests.filter((r) => r.key.startsWith("POST"))).toHaveLength(0);
  });

  it("서비스가 없고 끝난 서비스만 있으면 카드 없이 한 줄과 안내 (모두 멈추기 없음)", async () => {
    await renderPerms(view({ services: [] }));
    await waitFor(() => expect(screen.getByText("쇼핑 서비스, 11월 28일에 끝남")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "모두 멈추기" })).toBeNull();
  });

  it("불러오기 실패는 제목은 그대로 불러오지 못했어요", async () => {
    await renderPerms(undefined, { "GET /api/perms": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } });
    await waitFor(() => expect(screen.getByText("불러오지 못했어요")).toBeTruthy());
  });
});

describe("내 권한 빈 상태와 멈춤 (PermsEmpty, Paused, PausedHalf)", () => {
  it("빈 상태: 용이 이름 들어간 제목, 시키러 가기는 대화로", async () => {
    await renderPerms(view({ services: [], ended: [] }));
    await waitFor(() => expect(screen.getByText("대화에서 처음 시키면 쓸 돈을 정하게 돼요.")).toBeTruthy());
    expect(screen.getByText("아직 꽃용이에게 맡긴\n서비스가 없어요")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "모두 멈추기" })).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "시키러 가기" }));
    expect(mockRouter.navigate).toHaveBeenCalledWith("/");
  });

  it("체인 멈춤: 쉬는 중 안내와 흐린 카드. 다시 깨우기는 pause/prepare { paused: false } 뒤 서명 (진동)", async () => {
    const { app } = await renderPerms(view({ paused: { chain: true, server: true } }), { "POST /api/perms/pause/prepare": { body: sign } });
    await waitFor(() => expect(screen.getByText("꽃용이가 쉬는 중이에용")).toBeTruthy());
    expect(screen.getByText("깨우기 전까지 아무 데도 돈을 안 써요.")).toBeTruthy();
    expect(screen.queryByTestId("usage-bar")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "다시 깨우기" }));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/sign"));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/perms/pause/prepare")?.body).toEqual({ paused: false });
    expect(app.haptics.impactLight).toHaveBeenCalledTimes(1);
  });

  it("흐린 카드와 스위치는 반응이 없다", async () => {
    const { app } = await renderPerms(view({ paused: { chain: true, server: true } }));
    await waitFor(() => expect(screen.getByText("꽃용이가 쉬는 중이에용")).toBeTruthy());
    await fireEvent.press(screen.getByRole("switch", { name: "예약 서비스 권한" }));
    expect(app.mockApi.requests.filter((r) => r.key.startsWith("POST"))).toHaveLength(0);
  });

  it("서버만 멈춤: 마저 멈추기는 pause/prepare { paused: true } 뒤 서명, 다시 켜기는 서명 없이 pause/cancel", async () => {
    const { app } = await renderPerms(view({ paused: { chain: false, server: true } }), {
      "POST /api/perms/pause/prepare": { body: sign },
      "POST /api/perms/pause/cancel": { body: { paused: { chain: false, server: false } } },
    });
    await waitFor(() => expect(screen.getByText("앱에서는 멈췄어요")).toBeTruthy());
    expect(screen.getByText("마루 체인에서도 멈추려면\n파우치에서 한 번 승인해 주세요.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "다시 켜기" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/perms/pause/cancel")).toBe(1));
    expect(mockRouter.push).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "파우치로 마저 멈추기" }));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/sign"));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/perms/pause/prepare")?.body).toEqual({ paused: true });
  });

  it("끊김이면 멈춤 안내 버튼은 비활성", async () => {
    useOnlineStore.setState({ online: false });
    await renderPerms(view({ paused: { chain: true, server: true } }));
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 깨우기" })).toBeDisabled());
  });
});

describe("모두 멈추기 서명을 취소하면 (PausedHalf로)", () => {
  it("prepare에서 서버 멈춤이 바로 걸리므로, 서명을 취소해도 탭을 다시 읽어 PausedHalf가 된다", async () => {
    let paused = false;
    function Host() {
      const current = useSignStore((store) => store.current);
      return (
        <>
          <PermsTabContainer />
          {current ? <SignContainer /> : null}
        </>
      );
    }
    const app = createTestApp({
      handlers: {
        "GET /api/me": { body: ME },
        "GET /api/perms": () => ({ body: view({ paused: { chain: false, server: paused } }) }),
        "POST /api/perms/pause/prepare": () => {
          paused = true; // 서버 멈춤은 prepare에서 바로 걸린다
          return { body: sign };
        },
      },
    });
    app.pouchi.queueSign("cancelled");
    await renderWithApp(<Host />, app, { me: ME });
    await waitFor(() => expect(screen.getByRole("button", { name: "모두 멈추기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "모두 멈추기" }));
    await waitFor(() => expect(screen.getByText("앱에서는 멈췄어요")).toBeTruthy());
    expect(screen.getByRole("button", { name: "파우치로 마저 멈추기" })).toBeTruthy();
  });
});

describe("체인 스위치 판정 진동 (feedback.md: selection)", () => {
  function Host() {
    const current = useSignStore((store) => store.current);
    return (
      <>
        <PermsTabContainer />
        {current ? <SignContainer /> : null}
      </>
    );
  }
  async function toggleWith(judgedEnabled: boolean) {
    const app = createTestApp({
      handlers: {
        "GET /api/me": { body: ME },
        "GET /api/perms": { body: view() },
        "POST /api/perms/reservation-mock/prepare": { body: { next: "sign", step: sign } },
        "POST /api/perms/reservation-mock/complete": { body: { perm: perm("reservation-mock", "예약 서비스", { enabled: judgedEnabled }) } },
      },
    });
    await renderWithApp(<Host />, app, { me: ME });
    await waitFor(() => expect(screen.getByRole("switch", { name: "예약 서비스 권한" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("switch", { name: "예약 서비스 권한" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/perms/reservation-mock/complete")).toBe(1));
    return app;
  }

  it("판정이 스위치 값을 바꿨으면 선택 진동 한 번", async () => {
    const app = await toggleWith(false);
    await waitFor(() => expect(app.haptics.selection).toHaveBeenCalledTimes(1));
    expect(app.haptics.impactLight).not.toHaveBeenCalled();
  });

  it("판정 값이 그대로면 진동하지 않는다", async () => {
    const app = await toggleWith(true);
    await act(async () => undefined);
    expect(app.haptics.selection).not.toHaveBeenCalled();
  });

  it("서명을 취소하면 진동하지 않는다", async () => {
    const app = createTestApp({
      handlers: {
        "GET /api/me": { body: ME },
        "GET /api/perms": { body: view() },
        "POST /api/perms/reservation-mock/prepare": { body: { next: "sign", step: sign } },
      },
    });
    app.pouchi.queueSign("cancelled");
    await renderWithApp(<Host />, app, { me: ME });
    await waitFor(() => expect(screen.getByRole("switch", { name: "예약 서비스 권한" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("switch", { name: "예약 서비스 권한" }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(app.haptics.selection).not.toHaveBeenCalled();
    expect(app.haptics.impactLight).not.toHaveBeenCalled();
  });
});
