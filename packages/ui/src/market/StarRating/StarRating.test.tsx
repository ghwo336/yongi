import { render, screen, userEvent } from "@testing-library/react-native";
import { StarRating } from "./StarRating";

const starLabel = (n: number) => `별 ${n}개`;

describe("StarRating", () => {
  test("라디오 다섯, 누름 칸 44", async () => {
    await render(<StarRating value={0} onRate={() => undefined} starLabel={starLabel} />);
    expect(screen.getAllByRole("radio")).toHaveLength(5);
    expect(screen.getByRole("radio", { name: "별 3개" })).toHaveStyle({ width: 44, height: 44 });
    expect(screen.getByTestId("star-rating").props.accessibilityRole).toBe("radiogroup");
  });

  test("누른 별 수를 알린다", async () => {
    const onRate = jest.fn();
    await render(<StarRating value={0} onRate={onRate} starLabel={starLabel} />);
    await userEvent.press(screen.getByRole("radio", { name: "별 4개" }));
    expect(onRate).toHaveBeenCalledWith(4);
  });

  test("값 3은 별 3개가 선택 상태", async () => {
    await render(<StarRating value={3} onRate={() => undefined} starLabel={starLabel} />);
    expect(screen.getByRole("radio", { name: "별 3개" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "별 2개" })).not.toBeChecked();
  });

  test("비활성이면 알리지 않는다", async () => {
    const onRate = jest.fn();
    await render(<StarRating value={2} onRate={onRate} starLabel={starLabel} disabled />);
    await userEvent.press(screen.getByRole("radio", { name: "별 5개" }));
    expect(onRate).not.toHaveBeenCalled();
  });

  test("compact: 별 26, 사이 14, 칸은 별 크기고 누름 영역은 hitSlop으로 채운다 (DevAnswers1210)", async () => {
    await render(<StarRating compact value={2} onRate={() => undefined} starLabel={starLabel} />);
    expect(screen.getByTestId("star-rating")).toHaveStyle({ gap: 14 });
    const star = screen.getByRole("radio", { name: "별 3개" });
    expect(star).toHaveStyle({ width: 26, height: 26 });
    expect(star.props.hitSlop).toEqual({ top: 9, bottom: 9, left: 7, right: 7 });
  });
});
