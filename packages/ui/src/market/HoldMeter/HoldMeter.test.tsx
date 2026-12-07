import { fontFamilyFor } from "../../Text";
import { render, screen } from "@testing-library/react-native";
import { color, species } from "../../tokens";
import { HoldMeter } from "./HoldMeter";

describe("HoldMeter", () => {
  test("progressbar, 라벨은 이름과 남은 날", async () => {
    await render(<HoldMeter label="판매자에게 가기까지" left="2일 남았어요" progress={0.33} />);
    const bar = screen.getByRole("progressbar", { name: "판매자에게 가기까지, 2일 남았어요" });
    expect(bar.props.accessibilityValue).toEqual({ min: 0, max: 100, now: 33 });
  });

  test("큰 글 26 / 700, 막대 높이 8, 채움은 종 색", async () => {
    await render(<HoldMeter label="가" left="2일" progress={0.5} />);
    expect(screen.getByText("2일")).toHaveStyle({ fontSize: 26, fontFamily: fontFamilyFor("700")});
    expect(screen.getByTestId("hold-fill")).toHaveStyle({ height: 8, width: "50%", backgroundColor: species.flower.accent });
    expect(color.line).toBeTruthy();
  });

  test("범위 밖은 자른다", async () => {
    await render(<HoldMeter label="가" left="나" progress={3} />);
    expect(screen.getByTestId("hold-fill")).toHaveStyle({ width: "100%" });
  });
});
