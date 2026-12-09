import { fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import * as Reanimated from "react-native-reanimated";
import { color, motion } from "../tokens";
import { PressableRow } from "./PressableRow";
import { RowCornersContext } from "./rowCorners";
import { PressableScale } from "./PressableScale";

const down = (testID: string) => fireEvent(screen.getByTestId(testID), "pressIn");
const up = (testID: string) => fireEvent(screen.getByTestId(testID), "pressOut");

afterEach(() => jest.restoreAllMocks());

describe("PressableScale (버튼과 눌리는 카드)", () => {
  const view = (props: { disabled?: boolean } = {}) =>
    render(
      <PressableScale testID="b" onPress={() => undefined} {...props}>
        <Text>가</Text>
      </PressableScale>,
    );

  test("누르는 동안 크기 0.97, 떼면 1", async () => {
    await view();
    expect(screen.getByTestId("b")).toHaveStyle({ transform: [{ scale: 1 }] });
    await down("b");
    expect(screen.getByTestId("b")).toHaveStyle({ transform: [{ scale: motion.press.scale }] });
    await up("b");
    expect(screen.getByTestId("b")).toHaveStyle({ transform: [{ scale: 1 }] });
  });

  test("누를 때 100ms, 뗄 때 150ms", async () => {
    const timing = jest.spyOn(Reanimated, "withTiming");
    await view();
    await down("b");
    await up("b");
    expect(timing.mock.calls.map((call) => [call[0], (call[1] as { duration: number }).duration])).toEqual([
      [1, motion.press.inMs],
      [0, motion.press.outMs],
    ]);
  });

  test("비활성이면 눌러도 크기가 변하지 않는다", async () => {
    await view({ disabled: true });
    await down("b");
    expect(screen.getByTestId("b")).toHaveStyle({ transform: [{ scale: 1 }] });
  });

  test("동작 줄이기: 크기 변화 없이 투명도 0.6", async () => {
    jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
    await view();
    await down("b");
    expect(screen.getByTestId("b")).toHaveStyle({ opacity: 0.6 });
    expect(screen.getByTestId("b")).not.toHaveStyle({ transform: [{ scale: motion.press.scale }] });
  });
});

describe("PressableRow (목록 줄)", () => {
  const view = (props: { disabled?: boolean } = {}) =>
    render(
      <PressableRow testID="r" onPress={() => undefined} {...props}>
        <Text>가</Text>
      </PressableRow>,
    );

  test("덮개는 ink 6%, 누르면 바로 켜지고 뗄 때 150ms로 꺼진다", async () => {
    const timing = jest.spyOn(Reanimated, "withTiming");
    await view();
    expect(screen.getByTestId("press-overlay")).toHaveStyle({ opacity: 0, backgroundColor: color.pressOverlay });
    await down("r");
    expect(screen.getByTestId("press-overlay")).toHaveStyle({ opacity: 1 });
    expect(timing).not.toHaveBeenCalled();
    await up("r");
    expect(screen.getByTestId("press-overlay")).toHaveStyle({ opacity: 0 });
    expect(timing.mock.calls.map((call) => (call[1] as { duration: number }).duration)).toEqual([motion.press.outMs]);
  });

  test("줄 크기와 투명도는 그대로", async () => {
    await view();
    await down("r");
    expect(screen.getByTestId("r")).not.toHaveStyle({ opacity: 0.6 });
    expect(screen.getByTestId("r")).not.toHaveStyle({ transform: [{ scale: motion.press.scale }] });
  });

  test("덮개는 줄의 모서리를 따른다 (테두리 안쪽)", async () => {
    await render(
      <PressableRow testID="r" onPress={() => undefined} style={{ borderRadius: 20, borderWidth: 2 }}>
        <Text>가</Text>
      </PressableRow>,
    );
    expect(screen.getByTestId("press-overlay")).toHaveStyle({ borderTopLeftRadius: 18, borderTopRightRadius: 18, borderBottomLeftRadius: 18, borderBottomRightRadius: 18 });
  });

  test("모서리가 없는 줄의 덮개도 모서리 0", async () => {
    await view();
    expect(screen.getByTestId("press-overlay")).toHaveStyle({ borderTopLeftRadius: 0, borderBottomRightRadius: 0 });
  });

  test("덮개는 눌림을 가로채지 않는다", async () => {
    await view();
    expect(screen.getByTestId("press-overlay").props.pointerEvents).toBe("none");
  });

  test("비활성이면 덮개가 켜지지 않는다", async () => {
    await view({ disabled: true });
    await down("r");
    expect(screen.getByTestId("press-overlay")).toHaveStyle({ opacity: 0 });
  });

  test("동작 줄이기: 덮개 없이 투명도 0.6", async () => {
    jest.spyOn(Reanimated, "useReducedMotion").mockReturnValue(true);
    await view();
    expect(screen.queryByTestId("press-overlay")).toBeNull();
    await down("r");
    expect(screen.getByTestId("r")).toHaveStyle({ opacity: 0.6 });
  });

  describe("묶음 안 줄 (DR-92)", () => {
    const inGroup = (corners: { top: number; bottom: number; inset: number }, style?: object) =>
      render(
        <RowCornersContext.Provider value={corners}>
          <PressableRow testID="r" onPress={() => undefined} style={style}>
            <Text>가</Text>
          </PressableRow>
        </RowCornersContext.Provider>,
      );

    test("첫 줄은 위 두 모서리만 둥글다", async () => {
      await inGroup({ top: 20, bottom: 0, inset: 16 });
      expect(screen.getByTestId("press-overlay")).toHaveStyle({ borderTopLeftRadius: 20, borderTopRightRadius: 20, borderBottomLeftRadius: 0, borderBottomRightRadius: 0 });
    });

    test("끝 줄은 아래 두 모서리만 둥글다", async () => {
      await inGroup({ top: 0, bottom: 20, inset: 16 });
      expect(screen.getByTestId("press-overlay")).toHaveStyle({ borderTopLeftRadius: 0, borderBottomRightRadius: 20, borderBottomLeftRadius: 20 });
    });

    test("한 줄뿐이면 네 모서리 모두", async () => {
      await inGroup({ top: 20, bottom: 20, inset: 16 });
      expect(screen.getByTestId("press-overlay")).toHaveStyle({ borderTopLeftRadius: 20, borderBottomRightRadius: 20 });
    });

    test("줄은 묶음 옆 여백만큼 넓어져 덮개가 묶음 끝까지 닿는다", async () => {
      await inGroup({ top: 20, bottom: 20, inset: 16 });
      expect(screen.getByTestId("r")).toHaveStyle({ marginHorizontal: -16, paddingHorizontal: 16 });
    });

    test("혼자 모서리가 있는 줄은 자기 값을 쓴다", async () => {
      await inGroup({ top: 20, bottom: 0, inset: 16 }, { borderRadius: 14 });
      expect(screen.getByTestId("press-overlay")).toHaveStyle({ borderTopLeftRadius: 14, borderBottomLeftRadius: 14 });
      expect(screen.getByTestId("r")).not.toHaveStyle({ marginHorizontal: -16 });
    });
  });
});
