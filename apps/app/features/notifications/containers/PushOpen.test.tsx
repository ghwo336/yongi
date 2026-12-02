import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { ServicesProvider } from "../../../lib/services";
import { createTestApp } from "../../../testing/render";
import { mockRouter, resetRouter } from "../../../testing/router";
import { GateContainer } from "../../onboarding/containers/GateContainer";
import { useGateStore } from "../../onboarding/gate-store";
import { routeForDeepLink } from "../deep-link";
import { usePushOpen } from "../hooks/use-push-open";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(() => {
  resetRouter();
  useGateStore.getState().reset();
});

describe("푸시 링크 (notifications.md)", () => {
  it("심부름 링크는 상세, 대화와 알 수 없는 것은 대화 탭 (서버가 보내는 세 모양)", () => {
    expect(routeForDeepLink("yongi://errands/e1")).toEqual({ pathname: "/errands/[id]", params: { id: "e1" } });
    expect(routeForDeepLink("errands/e2")).toEqual({ pathname: "/errands/[id]", params: { id: "e2" } });
    expect(routeForDeepLink("/errands/e3?x=1")).toEqual({ pathname: "/errands/[id]", params: { id: "e3" } });
    expect(routeForDeepLink("yongi://chat")).toEqual({ pathname: "/" });
    expect(routeForDeepLink("yongi://something/else")).toEqual({ pathname: "/" });
    expect(routeForDeepLink("errands/")).toEqual({ pathname: "/" });
    expect(routeForDeepLink("errands/%E0%A4%A")).toEqual({ pathname: "/" }); // 깨진 칸 값
  });

  const wrapper = (app: ReturnType<typeof createTestApp>) =>
    function Wrapper({ children }: { children: ReactNode }) {
      return <ServicesProvider services={app.services}>{children}</ServicesProvider>;
    };

  it("켜져 있을 때 누른 알림은 그 화면을 연다 (세션이 있을 때만)", async () => {
    const app = createTestApp();
    await app.session.set("tok");
    useGateStore.getState().decide("/");
    let listener: ((link: string) => void) | undefined;
    app.push.onOpened.mockImplementation((l) => {
      listener = l;
      return () => undefined;
    });
    await renderHook(() => usePushOpen(), { wrapper: wrapper(app) });
    listener?.("yongi://errands/e1");
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/errands/[id]", params: { id: "e1" } });
    listener?.("yongi://chat");
    expect(mockRouter.navigate).toHaveBeenCalledWith("/");
  });

  it("꺼져 있다가 알림으로 켜졌으면 그 링크를 연다", async () => {
    const app = createTestApp();
    await app.session.set("tok");
    useGateStore.getState().decide("/");
    app.push.initialOpened.mockResolvedValue("errands/e9");
    await renderHook(() => usePushOpen(), { wrapper: wrapper(app) });
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/errands/[id]", params: { id: "e9" } }));
  });

  it("로그인 전에는 열지 않는다", async () => {
    const app = createTestApp();
    let listener: ((link: string) => void) | undefined;
    app.push.onOpened.mockImplementation((l) => {
      listener = l;
      return () => undefined;
    });
    await renderHook(() => usePushOpen(), { wrapper: wrapper(app) });
    listener?.("yongi://errands/e1");
    expect(mockRouter.push).not.toHaveBeenCalled();
  });
});

describe("푸시 링크는 문지기가 정한 뒤에 (cold start)", () => {
  const meOk = { user: { displayName: "호재", yongiName: "꽃용이", species: "flower", verifyDeferred: false, wakeDeferred: false }, agent: { awake: true, wakeSteps: [] }, identity: { verified: true } };

  async function renderGated(me: unknown) {
    const app = createTestApp({ handlers: { "GET /api/me": { body: me } } });
    await app.session.set("tok");
    app.push.hasAsked.mockResolvedValue(true);
    app.push.initialOpened.mockResolvedValue("yongi://errands/e9");
    const queryClient = new (jest.requireActual("@tanstack/react-query").QueryClient)();
    const { QueryClientProvider } = jest.requireActual("@tanstack/react-query");
    function Both() {
      usePushOpen();
      return <GateContainer />;
    }
    await renderHook(() => undefined, { wrapper: ({ children }: { children: ReactNode }) => <ServicesProvider services={app.services}><QueryClientProvider client={queryClient}>{children}<Both /></QueryClientProvider></ServicesProvider> });
    return app;
  }

  it("가입을 마친 사람은 문지기가 대화로 보낸 뒤 상세를 연다 (replace 다음 push)", async () => {
    await renderGated(meOk);
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/errands/[id]", params: { id: "e9" } }));
    expect(mockRouter.replace).toHaveBeenCalledWith("/");
    expect(mockRouter.replace.mock.invocationCallOrder[0]).toBeLessThan(mockRouter.push.mock.invocationCallOrder[0] ?? 0);
  });

  it("가입이 덜 끝났으면 링크를 버린다 (문지기가 가입 화면으로)", async () => {
    await renderGated({ ...meOk, identity: { verified: false } });
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/verify"));
    expect(mockRouter.push).not.toHaveBeenCalled();
  });
});
