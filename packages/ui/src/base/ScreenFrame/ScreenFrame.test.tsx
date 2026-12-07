import { render, screen } from "@testing-library/react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { Text } from "react-native";
import { space } from "../../tokens";
import { ScreenFrame } from "./ScreenFrame";

describe("ScreenFrame", () => {
  test("머리, 내용, 아래 줄을 순서대로 그린다", async () => {
    await render(
      <ScreenFrame gap={10} head={<Text>머리</Text>} bottom={<Text>아래</Text>}>
        <Text>내용</Text>
      </ScreenFrame>,
    );
    expect(screen.getByText("머리")).toBeTruthy();
    expect(screen.getByText("내용")).toBeTruthy();
    expect(screen.getByText("아래")).toBeTruthy();
  });

  test("위쪽 내용 옆은 토큰 24, 가운데는 28, 칸 간격은 gap", async () => {
    await render(
      <ScreenFrame gap={18}>
        <Text>가</Text>
      </ScreenFrame>,
    );
    const top = screen.getByText("가").parent!;
    expect(top).toHaveStyle({ paddingHorizontal: space.screenOnboarding, paddingTop: 20, gap: 18 });
    await render(
      <ScreenFrame gap={18} centered>
        <Text>나</Text>
      </ScreenFrame>,
    );
    expect(screen.getByText("나").parent!).toHaveStyle({ paddingHorizontal: 28, justifyContent: "center" });
  });

  test("옆 값, 위 값을 보드대로 바꿀 수 있다", async () => {
    await render(
      <ScreenFrame gap={18} side={36} topPad={8}>
        <Text>다</Text>
      </ScreenFrame>,
    );
    expect(screen.getByText("다").parent!).toHaveStyle({ paddingHorizontal: 36, paddingTop: 8 });
  });

  test("아래 줄 아래는 40, 안전 영역이 크면 그만큼", async () => {
    await render(
      <ScreenFrame gap={0} bottom={<Text>줄</Text>}>
        <Text>내용</Text>
      </ScreenFrame>,
    );
    expect(screen.getByText("줄").parent!).toHaveStyle({ paddingBottom: 40, paddingHorizontal: 20, gap: 4 });
    await render(
      <SafeAreaInsetsContext.Provider value={{ top: 0, left: 0, right: 0, bottom: 52 }}>
        <ScreenFrame gap={0} bottom={<Text>줄2</Text>} bottomPadTop={12}>
          <Text>내용</Text>
        </ScreenFrame>
      </SafeAreaInsetsContext.Provider>,
    );
    expect(screen.getByText("줄2").parent!).toHaveStyle({ paddingBottom: 52, paddingTop: 12 });
  });

  test("아래 줄이 없으면 그리지 않는다", async () => {
    await render(
      <ScreenFrame gap={0}>
        <Text>내용</Text>
      </ScreenFrame>,
    );
    expect(screen.queryByText("줄")).toBeNull();
  });
});
