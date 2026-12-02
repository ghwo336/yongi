import { render, screen } from "@testing-library/react-native";
import { color } from "../../tokens";
import { TrainLeg } from "./TrainLeg";

const props = { dep: { time: "08:00", station: "서울" }, arr: { time: "10:40", station: "부산" }, trainType: "KTX", depLabel: "출발", arrLabel: "도착" };

describe("TrainLeg", () => {
  test("시각, 역, 열차 종류를 그린다", async () => {
    await render(<TrainLeg {...props} />);
    for (const text of ["08:00", "10:40", "서울", "부산", "KTX"]) expect(screen.getByText(text)).toBeTruthy();
  });

  test("한 덩어리로 읽힌다", async () => {
    await render(<TrainLeg {...props} />);
    expect(screen.getByLabelText("서울 08:00 출발, 부산 10:40 도착, KTX")).toBeTruthy();
  });

  test("md는 시각 20, lg는 22, 고정폭 숫자", async () => {
    await render(<TrainLeg {...props} />);
    expect(screen.getByText("08:00")).toHaveStyle({ fontSize: 20, color: color.ink, fontVariant: ["tabular-nums"] });
    await render(<TrainLeg {...props} size="lg" />);
    expect(screen.getByText("08:00")).toHaveStyle({ fontSize: 22 });
  });
});
