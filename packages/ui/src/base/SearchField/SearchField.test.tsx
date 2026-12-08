import { fireEvent, render, screen, userEvent } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { SearchField } from "./SearchField";

describe("SearchField", () => {
  test("높이 44, 모서리 22, 쉬는 때 바탕 surface, 이름은 안내 글", async () => {
    await render(<SearchField value="" placeholder="노트에서 찾기" onChangeText={() => undefined} />);
    expect(screen.getByTestId("search-field")).toHaveStyle({ height: 44, borderRadius: 22, backgroundColor: color.surface });
    expect(screen.getByLabelText("노트에서 찾기")).toBeTruthy();
    expect(screen.getByTestId("icon-search", HIDDEN)).toBeTruthy();
  });

  test("초점이면 1.5 ink 테두리와 흰 바탕", async () => {
    await render(<SearchField value="엄마" placeholder="노트에서 찾기" onChangeText={() => undefined} />);
    await fireEvent(screen.getByTestId("search-field-input"), "focus");
    expect(screen.getByTestId("search-field")).toHaveStyle({ borderWidth: 1.5, borderColor: color.ink, backgroundColor: color.bg });
  });

  test("글을 쓰면 알린다", async () => {
    const onChangeText = jest.fn();
    await render(<SearchField value="" placeholder="노트에서 찾기" onChangeText={onChangeText} />);
    await userEvent.type(screen.getByTestId("search-field-input"), "엄");
    expect(onChangeText).toHaveBeenCalledWith("엄");
  });

  test("onPress면 입력칸 없이 누르기만 한다", async () => {
    const onPress = jest.fn();
    await render(<SearchField value="" placeholder="노트에서 찾기" onPress={onPress} />);
    expect(screen.queryByTestId("search-field-input")).toBeNull();
    await userEvent.press(screen.getByTestId("search-field"));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByText("노트에서 찾기")).toHaveStyle({ color: color.chevron });
  });

  test("누르는 동안 줄 전체 투명도 0.6", async () => {
    await render(<SearchField value="" placeholder="노트에서 찾기" onPress={() => undefined} />);
    await fireEvent(screen.getByTestId("search-field"), "responderGrant", { nativeEvent: { touches: [], pageX: 0, pageY: 0, locationX: 0, locationY: 0, timestamp: 0 }, persist: () => undefined });
    expect(screen.getByTestId("search-field")).toHaveStyle({ opacity: 0.6 });
  });
});
