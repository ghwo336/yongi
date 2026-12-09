import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import { PagerContext, TabPagerScene, TabPagerSync, useTabPagerMomentum, useTabPagerZone } from "./pager-context";
import type { Pager } from "./pager-context";

function makePager(overrides: Partial<Pager> = {}): Pager {
  return {
    position: { value: 1 },
    width: { value: 400 },
    currentIndex: { value: 1 },
    zoneTouch: { value: false },
    setMomentum: jest.fn(),
    swiped: { current: false },
    register: jest.fn(),
    ...overrides,
  } as unknown as Pager;
}

function Zoned() {
  const zone = useTabPagerZone();
  const momentum = useTabPagerMomentum();
  return <View testID="zone" {...zone} {...momentum} />;
}

describe("탭 틀 부품", () => {
  it("밀기로 넘어온 탭은 화면 읽기 초점을 가져오고, 메뉴바 누름으로 넘어온 탭은 가져오지 않는다", async () => {
    const send = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockImplementation(() => undefined);
    try {
      const pager = makePager();
      const scene = (focused: boolean) => (
        <PagerContext.Provider value={pager}>
          <TabPagerScene index={1} focused={focused}>
            <View testID="page" />
          </TabPagerScene>
        </PagerContext.Provider>
      );
      const { rerender } = await render(scene(false));
      await rerender(scene(true)); // 메뉴바 누름: swiped 꺼짐
      expect(send).not.toHaveBeenCalled();
      await rerender(scene(false));
      pager.swiped.current = true; // 밀기로 넘어감
      await rerender(scene(true));
      expect(send).toHaveBeenCalledTimes(1);
      expect(send.mock.calls[0]?.[1]).toBe("focus");
      expect(pager.swiped.current).toBe(false); // 한 번만
    } finally {
      send.mockRestore();
    }
  });

  it("화면은 (번호 - 위치) * 폭만큼 옆으로 있다", async () => {
    const pager = makePager();
    await render(
      <PagerContext.Provider value={pager}>
        <TabPagerScene index={2} focused>
          <View testID="page" />
        </TabPagerScene>
      </PagerContext.Provider>,
    );
    expect(StyleSheet.flatten(screen.getByTestId("page").parent?.props.style)).toMatchObject({ transform: [{ translateX: 400 }] });
    pager.position.value = 1.25;
    await render(
      <PagerContext.Provider value={pager}>
        <TabPagerScene index={1} focused>
          <View testID="page2" />
        </TabPagerScene>
      </PagerContext.Provider>,
    );
    expect(StyleSheet.flatten(screen.getByTestId("page2").parent?.props.style)).toMatchObject({ transform: [{ translateX: -100 }] });
  });

  it("지금 탭이 아닌 화면은 처음에는 비어 있고(숨김), 잠시 뒤 미리 그려진다", async () => {
    jest.useFakeTimers();
    try {
      const pager = makePager();
      await render(
        <PagerContext.Provider value={pager}>
          <TabPagerScene index={3} focused={false}>
            <View testID="far" />
          </TabPagerScene>
        </PagerContext.Provider>,
      );
      expect(screen.queryByTestId("far", { includeHiddenElements: true })).toBeNull();
      await act(async () => {
        jest.advanceTimersByTime(500);
      });
      expect(screen.getByTestId("far", { includeHiddenElements: true })).toBeTruthy();
      expect(StyleSheet.flatten(screen.getByTestId("far", { includeHiddenElements: true }).parent?.props.style)).toMatchObject({ transform: [{ translateX: 800 }] });
    } finally {
      jest.useRealTimers();
    }
  });

  it("탭이 바뀌면(메뉴바 누름) 위치가 바로 맞고, 지금 탭과 바꾸기 함수를 알린다", async () => {
    const pager = makePager();
    const go = jest.fn();
    await render(
      <PagerContext.Provider value={pager}>
        <TabPagerSync index={3} go={go} />
      </PagerContext.Provider>,
    );
    expect(pager.position.value).toBe(3);
    expect(pager.currentIndex.value).toBe(3);
    expect(pager.register).toHaveBeenCalledWith({ index: 3, go });
  });

  it("구역에서 손을 대면 이 손길은 밀기가 아니다", async () => {
    const pager = makePager();
    await render(
      <PagerContext.Provider value={pager}>
        <Zoned />
      </PagerContext.Provider>,
    );
    await fireEvent(screen.getByTestId("zone"), "touchStart");
    expect(pager.zoneTouch.value).toBe(true);
  });

  it("관성 스크롤이 시작하고 끝나면 틀에 알린다", async () => {
    const pager = makePager();
    await render(
      <PagerContext.Provider value={pager}>
        <Zoned />
      </PagerContext.Provider>,
    );
    await fireEvent(screen.getByTestId("zone"), "momentumScrollBegin");
    await fireEvent(screen.getByTestId("zone"), "momentumScrollEnd");
    expect(pager.setMomentum).toHaveBeenNthCalledWith(1, true);
    expect(pager.setMomentum).toHaveBeenNthCalledWith(2, false);
  });

  it("틀 밖에서는 아무 일도 하지 않는다", async () => {
    await render(<Zoned />);
    await fireEvent(screen.getByTestId("zone"), "touchStart");
    await fireEvent(screen.getByTestId("zone"), "momentumScrollBegin");
  });
});
