import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";
import { ServicesProvider } from "../../../lib/services";
import { createTestApp } from "../../../testing/render";
import { mockRouter, resetRouter } from "../../../testing/router";
import { routeForDeepLink } from "../deep-link";
import { usePushOpen } from "../hooks/use-push-open";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(() => resetRouter());

describe("푸시 링크 (notifications.md)", () => {
  it("심부름 링크는 상세, 대화와 알 수 없는 것은 대화 탭 (서버가 보내는 세 모양)", () => {
    expect(routeForDeepLink("yongi://errands/e1")).toEqual({ pathname: "/errands/[id]", params: { id: "e1" } });
    expect(routeForDeepLink("errands/e2")).toEqual({ pathname: "/errands/[id]", params: { id: "e2" } });
    expect(routeForDeepLink("/errands/e3?x=1")).toEqual({ pathname: "/errands/[id]", params: { id: "e3" } });
    expect(routeForDeepLink("yongi://chat")).toEqual({ pathname: "/" });
    expect(routeForDeepLink("yongi://something/else")).toEqual({ pathname: "/" });
    expect(routeForDeepLink("errands/")).toEqual({ pathname: "/" });
  });

  const wrapper = (app: ReturnType<typeof createTestApp>) =>
    function Wrapper({ children }: { children: ReactNode }) {
      return <ServicesProvider services={app.services}>{children}</ServicesProvider>;
    };

  it("켜져 있을 때 누른 알림은 그 화면을 연다 (세션이 있을 때만)", async () => {
    const app = createTestApp();
    await app.session.set("tok");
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
