import { act, renderHook } from "@testing-library/react-native";
import { focus, mockRouter, pressAndroidBack, resetRouter } from "../../testing/router";
import { useTabsBack } from "./use-tabs-back";

jest.mock("expo-router", () => jest.requireActual("../../testing/router").routerMock);

beforeEach(() => resetRouter());

describe("탭에서 안드로이드 뒤로", () => {
  it("대화 탭이 아니면 대화 탭으로 간다", async () => {
    focus.segments = ["(tabs)", "errands"];
    await renderHook(() => useTabsBack());
    await act(async () => pressAndroidBack());
    expect(mockRouter.navigate).toHaveBeenCalledWith("/");
  });

  it("대화 탭에서는 손대지 않는다 (OS 기본)", async () => {
    focus.segments = ["(tabs)"];
    await renderHook(() => useTabsBack());
    await act(async () => pressAndroidBack());
    expect(mockRouter.navigate).not.toHaveBeenCalled();
  });

  it("탭 위에 쌓인 화면에서는 손대지 않는다", async () => {
    focus.segments = ["errands", "[id]"];
    await renderHook(() => useTabsBack());
    await act(async () => pressAndroidBack());
    expect(mockRouter.navigate).not.toHaveBeenCalled();
  });
});
