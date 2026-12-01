import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { species } from "../../tokens";
import { YongiThemeProvider, makeTheme, resolveColor, useYongiTheme } from "./theme";

function Probe() {
  const theme = useYongiTheme();
  return <Text>{`${theme.species}:${theme.accent}:${theme.accentTint}`}</Text>;
}

describe("YongiTheme", () => {
  test("기본은 꽃용이 색", async () => {
    await render(<Probe />);
    expect(screen.getByText(`flower:${species.flower.accent}:${species.flower.accentTint}`)).toBeTruthy();
  });

  test("Provider가 종 색으로 바꾼다", async () => {
    await render(
      <YongiThemeProvider species="forest">
        <Probe />
      </YongiThemeProvider>,
    );
    expect(screen.getByText(`forest:${species.forest.accent}:${species.forest.accentTint}`)).toBeTruthy();
  });

  test("resolveColor는 accent, accentTint를 테마에서 읽는다", () => {
    const theme = makeTheme("star");
    expect(resolveColor("accent", theme)).toBe(species.star.accent);
    expect(resolveColor("accentTint", theme)).toBe(species.star.accentTint);
    expect(resolveColor("ink", theme)).toBe("#1E2320");
  });
});
