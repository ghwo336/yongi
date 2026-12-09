import { render, screen, userEvent } from "@testing-library/react-native";
import { color } from "../../tokens";
import { SheetFail, SheetLoading } from "./SheetState";

describe("SheetState", () => {
  test("불러오는 중: 한 줄과 busy", async () => {
    await render(<SheetLoading label="불러오는 중" />);
    expect(screen.getByLabelText("불러오는 중")).toBeBusy();
    expect(screen.getAllByText("불러오는 중").length).toBeGreaterThan(0);
  });

  test("불러오기 점은 PulseDots 8, muted (DR-75)", async () => {
    await render(<SheetLoading label="불러오는 중" />);
    const dots = screen.getAllByTestId("pulse-dot", { includeHiddenElements: true });
    expect(dots).toHaveLength(3);
    expect(dots[0]).toHaveStyle({ width: 8, height: 8, backgroundColor: color.muted });
  });

  test("실패: 글과 다시 시도, 누르면 콜백", async () => {
    const onRetry = jest.fn();
    await render(<SheetFail label="못 불러왔어요" retryLabel="다시 시도" onRetry={onRetry} />);
    expect(screen.getByText("못 불러왔어요")).toBeTruthy();
    await userEvent.press(screen.getByRole("button", { name: "다시 시도" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  test("다시 시도는 굵은 글 14 ink, 밑줄 없음", async () => {
    await render(<SheetFail label="못 불러왔어요" retryLabel="다시 시도" onRetry={() => undefined} />);
    expect(screen.getByText("다시 시도")).toHaveStyle({ fontSize: 14, color: color.ink, textDecorationLine: "none" });
  });

  test("끊김이면 다시 시도가 비활성", async () => {
    const onRetry = jest.fn();
    await render(<SheetFail label="못 불러왔어요" retryLabel="다시 시도" onRetry={onRetry} disabled />);
    await userEvent.press(screen.getByRole("button", { name: "다시 시도" }));
    expect(onRetry).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "다시 시도" })).toBeDisabled();
  });
});
