import { render, screen, userEvent } from "@testing-library/react-native";
import { color, species } from "../../tokens";
import { SpeciesCard } from "./SpeciesCard";

describe("SpeciesCard", () => {
  test("라디오로 읽히고 고른 상태가 checked", async () => {
    await render(<SpeciesCard species="flower" name="꽃용이" selected onPress={() => undefined} />);
    expect(screen.getByRole("radio", { name: "꽃용이" })).toBeChecked();
    expect(screen.getByRole("radio")).toHaveStyle({ borderWidth: 2, borderColor: species.flower.accent });
    expect(screen.getByTestId("species-check")).toBeTruthy();
  });

  test("안 고르면 체크 원이 없고 테두리는 line", async () => {
    await render(<SpeciesCard species="forest" name="숲용이" onPress={() => undefined} />);
    expect(screen.queryByTestId("species-check")).toBeNull();
    expect(screen.getByRole("radio")).not.toBeChecked();
    expect(screen.getByRole("radio")).toHaveStyle({ borderWidth: 1, borderColor: color.line });
  });

  test("카드 전체를 누르면 콜백", async () => {
    const onPress = jest.fn();
    await render(<SpeciesCard species="water" name="물용이" onPress={onPress} />);
    await userEvent.press(screen.getByText("물용이"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("표시 글은 카드 라벨에 같이 읽힌다", async () => {
    await render(<SpeciesCard species="flower" name="꽃용이" selected tag={{ text: "지금 용이", tone: "accent" }} onPress={() => undefined} />);
    expect(screen.getByRole("radio", { name: "꽃용이, 지금 용이" })).toBeTruthy();
    expect(screen.getByText("지금 용이")).toHaveStyle({ color: species.flower.accent });
  });
});
