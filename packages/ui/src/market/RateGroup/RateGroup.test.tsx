import { render, screen, userEvent } from "@testing-library/react-native";
import { color } from "../../tokens";
import { RateGroup } from "./RateGroup";

const base = {
  question: "별용이와 거래는 어땠어요?",
  hint: "별점은 별용이의 평판에 남아요",
  doneLabel: "내 별점",
  onRate: () => undefined,
  starLabel: (n: number) => `별 ${n}개`,
} as const;

describe("RateGroup", () => {
  test("아직 안 줬으면 회색 바탕 모서리 20, 안쪽 14 16 묶음에 물음 14/600, 별 다섯, 12 muted 안내", async () => {
    await render(<RateGroup {...base} value={0} />);
    expect(screen.getByTestId("rate-group")).toHaveStyle({ backgroundColor: color.surface, borderRadius: 20, paddingVertical: 14, paddingHorizontal: 16, gap: 10 });
    expect(screen.getByText("별용이와 거래는 어땠어요?")).toHaveStyle({ fontSize: 14, color: color.ink });
    expect(screen.getByText("별점은 별용이의 평판에 남아요")).toHaveStyle({ fontSize: 12, color: color.muted });
    expect(screen.getAllByRole("radio")).toHaveLength(5);
    expect(screen.getByRole("radio", { name: "별 1개" })).toHaveStyle({ width: 26, height: 26 });
  });

  test("별을 누르면 알린다, 비활성이면 알리지 않는다", async () => {
    const onRate = jest.fn();
    const { rerender } = await render(<RateGroup {...base} value={0} onRate={onRate} />);
    await userEvent.press(screen.getByRole("radio", { name: "별 4개" }));
    expect(onRate).toHaveBeenCalledWith(4);
    await rerender(<RateGroup {...base} value={0} onRate={onRate} disabled />);
    await userEvent.press(screen.getByRole("radio", { name: "별 5개" }));
    expect(onRate).toHaveBeenCalledTimes(1);
  });

  test("매긴 뒤에는 한 줄 묶음: 내 별점 + 작은 별 다섯 (채움 4, 빈 1), 별을 누를 수 없다", async () => {
    await render(<RateGroup {...base} value={4} />);
    expect(screen.getByTestId("rate-group-done")).toHaveStyle({ backgroundColor: color.surface, borderRadius: 20, minHeight: 52, paddingHorizontal: 16 });
    expect(screen.getByText("내 별점")).toHaveStyle({ fontSize: 15 });
    expect(screen.getAllByTestId("rate-star-filled")).toHaveLength(4);
    expect(screen.getAllByTestId("rate-star-empty")).toHaveLength(1);
    expect(screen.getAllByTestId("rate-star-filled")[0]?.props.width).toBe(16);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByText("별점은 별용이의 평판에 남아요")).toBeNull();
    expect(screen.getByLabelText("내 별점, 별 4개")).toBeTruthy();
  });
});
