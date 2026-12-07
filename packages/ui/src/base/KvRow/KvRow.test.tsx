import { fontFamilyFor } from "../../Text";
import { render, screen, userEvent } from "@testing-library/react-native";
import { color, species } from "../../tokens";
import { KvRow } from "./KvRow";

describe("KvRow", () => {
  test('한 덩어리로 "이름, 값"으로 읽힌다', async () => {
    await render(<KvRow label="합계" value="9,500원" />);
    expect(screen.getByLabelText("합계, 9,500원")).toBeTruthy();
  });

  test.each([
    ["danger", color.danger],
    ["accent", species.flower.accent],
    ["default", color.ink],
  ] as const)("값 색 %s", async (tone, expected) => {
    await render(<KvRow label="가" value="값" tone={tone} />);
    expect(screen.getByText("값")).toHaveStyle({ color: expected });
  });

  test("강조는 600", async () => {
    await render(<KvRow label="가" value="값" tone="strong" />);
    expect(screen.getByText("값")).toHaveStyle({ fontFamily: fontFamilyFor("600")});
  });

  test("동작을 누르면 콜백", async () => {
    const onPress = jest.fn();
    await render(<KvRow label="한 번에" value="5만 원" action={{ label: "바꾸기", onPress }} />);
    await userEvent.press(screen.getByRole("button", { name: "바꾸기" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("동작 터치 영역은 44 이상", async () => {
    await render(<KvRow label="가" value="값" action={{ label: "바꾸기", onPress: () => undefined }} />);
    const slop = screen.getByRole("button", { name: "바꾸기" }).props.hitSlop as { top: number; bottom: number };
    expect(18 + slop.top + slop.bottom).toBeGreaterThanOrEqual(44);
  });
});
