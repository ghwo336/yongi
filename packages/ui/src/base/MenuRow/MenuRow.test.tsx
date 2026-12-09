import { render, screen, userEvent } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color, size } from "../../tokens";
import { MenuRow } from "./MenuRow";

describe("MenuRow", () => {
  test('버튼이고 라벨은 "이름, 값"', async () => {
    const onPress = jest.fn();
    await render(<MenuRow icon="wallet" label="지갑" value="54,000원" onPress={onPress} />);
    await userEvent.press(screen.getByRole("button", { name: "지갑, 54,000원" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("꺾쇠가 기본이고 chevron=false면 없다", async () => {
    await render(<MenuRow icon="wallet" label="지갑" onPress={() => undefined} />);
    expect(screen.getByTestId("icon-chevron", HIDDEN)).toBeTruthy();
    await render(<MenuRow icon="trash" label="계정 지우기" chevron={false} onPress={() => undefined} />);
    expect(screen.queryByTestId("icon-chevron", HIDDEN)).toBeNull();
  });

  test("빨강 줄", async () => {
    await render(<MenuRow icon="trash" label="계정 지우기" tone="danger" chevron={false} onPress={() => undefined} />);
    expect(screen.getByText("계정 지우기")).toHaveStyle({ color: color.danger });
  });

  test("누를 수 없으면 콜백이 없다", async () => {
    const onPress = jest.fn();
    await render(<MenuRow icon="idCard" label="본인 인증" value="카카오로 됨" chevron={false} disabled onPress={onPress} />);
    await userEvent.press(screen.getByText("본인 인증"));
    expect(onPress).not.toHaveBeenCalled();
  });

  test("줄 높이 56 (DR-66, MeNew 보드)", async () => {
    await render(<MenuRow icon="wallet" label="지갑" onPress={() => undefined} />);
    expect(screen.getByRole("button", { name: "지갑" })).toHaveStyle({ minHeight: 56 });
  });

  test("아이콘 20, 꺾쇠 16은 토큰 크기", async () => {
    await render(<MenuRow icon="wallet" label="지갑" onPress={() => undefined} />);
    expect(screen.getByTestId("icon-wallet", HIDDEN).props.width).toBe(size.icon[4]);
    expect(screen.getByTestId("icon-chevron", HIDDEN).props.width).toBe(size.icon[2]);
  });
});
