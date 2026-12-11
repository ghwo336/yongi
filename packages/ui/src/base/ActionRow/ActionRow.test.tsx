import { render, screen, userEvent } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color, radius, size } from "../../tokens";
import { ActionRow } from "./ActionRow";

describe("ActionRow", () => {
  test('줄 하나가 버튼이고 라벨은 "제목, 설명"', async () => {
    const onPress = jest.fn();
    await render(<ActionRow icon="reserve" title="다시 잡기" sub="꽃용이가 별용이와 새 날을 맞춰요" onPress={onPress} />);
    await userEvent.press(screen.getByRole("button", { name: "다시 잡기, 꽃용이가 별용이와 새 날을 맞춰요" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("설명이 없으면 라벨은 제목만", async () => {
    await render(<ActionRow icon="repeat" title="거래 접기" onPress={() => undefined} />);
    expect(screen.getByRole("button", { name: "거래 접기" })).toBeTruthy();
  });

  test("테두리 1 line, 모서리 14, 높이 64 이상, 옆 14", async () => {
    await render(<ActionRow icon="reserve" title="다시 잡기" onPress={() => undefined} />);
    expect(screen.getByRole("button", { name: "다시 잡기" })).toHaveStyle({ borderWidth: 1, borderColor: color.line, borderRadius: radius.field, minHeight: 64, paddingHorizontal: 14 });
  });

  test("아이콘 20, 꺾쇠 16", async () => {
    await render(<ActionRow icon="reserve" title="다시 잡기" onPress={() => undefined} />);
    expect(screen.getByTestId("icon-reserve", HIDDEN).props.width).toBe(size.icon[5]);
    expect(screen.getByTestId("icon-chevron", HIDDEN).props.width).toBe(size.icon[3]);
  });

  test("제목 15 ink, 설명 12/17 muted", async () => {
    await render(<ActionRow icon="reserve" title="다시 잡기" sub="돈은 그대로 맡겨 둬요" onPress={() => undefined} />);
    expect(screen.getByText("다시 잡기")).toHaveStyle({ fontSize: 15, color: color.ink });
    expect(screen.getByText("돈은 그대로 맡겨 둬요")).toHaveStyle({ fontSize: 12, lineHeight: 17, color: color.muted });
  });

  test("꺼짐: 누름 없음, 투명도 0.4", async () => {
    const onPress = jest.fn();
    await render(<ActionRow icon="reserve" title="다시 잡기" disabled onPress={onPress} />);
    const row = screen.getByRole("button", { name: "다시 잡기" });
    expect(row).toBeDisabled();
    expect(screen.getByTestId("action-row")).toHaveStyle({ opacity: 0.4 });
    await userEvent.press(row);
    expect(onPress).not.toHaveBeenCalled();
  });

  test("누름 덮개는 모서리 14 안 (테두리 1을 뺀 안쪽 13)", async () => {
    await render(<ActionRow icon="reserve" title="다시 잡기" onPress={() => undefined} />);
    expect(screen.getByTestId("press-overlay", HIDDEN)).toHaveStyle({ borderTopLeftRadius: 13, borderBottomRightRadius: 13, backgroundColor: color.pressOverlay });
  });
});
