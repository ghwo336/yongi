import { render, screen, userEvent } from "@testing-library/react-native";
import { color } from "../../tokens";
import { ServiceLimitCard } from "./ServiceLimitCard";

const base = {
  icon: "reserve" as const,
  name: "예약 서비스",
  until: "12월 7일까지",
  enabled: true,
  switchLabel: "예약 서비스 권한",
  onToggle: () => undefined,
  onPress: () => undefined,
};
const usage = { usedLabel: "20,000원 씀", limitLabel: "150,000원까지", ratio: 0.13 };

describe("ServiceLimitCard", () => {
  test("카드는 버튼, 안의 스위치는 따로 읽힌다", async () => {
    await render(<ServiceLimitCard {...base} usage={usage} memo="한 번에 5만 원까지" />);
    expect(screen.getByRole("button", { name: "예약 서비스, 12월 7일까지" })).toBeTruthy();
    expect(screen.getByRole("switch", { name: "예약 서비스 권한" })).toBeChecked();
    expect(screen.getByRole("progressbar")).toBeTruthy();
    expect(screen.getByText("한 번에 5만 원까지")).toBeTruthy();
  });

  test("스위치를 누르면 onToggle만, 카드를 누르면 onPress", async () => {
    const onToggle = jest.fn();
    const onPress = jest.fn();
    await render(<ServiceLimitCard {...base} onToggle={onToggle} onPress={onPress} />);
    await userEvent.press(screen.getByRole("switch"));
    expect(onToggle).toHaveBeenCalledWith(false);
    expect(onPress).not.toHaveBeenCalled();
    await userEvent.press(screen.getByText("예약 서비스"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("끔", async () => {
    await render(<ServiceLimitCard {...base} enabled={false} />);
    expect(screen.getByRole("switch")).not.toBeChecked();
  });

  test("흐림: 스위치 끔, 막대와 메모 없음", async () => {
    const onToggle = jest.fn();
    await render(<ServiceLimitCard {...base} dim usage={usage} memo="메모" onToggle={onToggle} />);
    await userEvent.press(screen.getByRole("switch"));
    expect(onToggle).not.toHaveBeenCalled();
    expect(screen.getByRole("switch")).not.toBeChecked();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.queryByText("메모")).toBeNull();
    expect(screen.getByText("예약 서비스")).toHaveStyle({ color: color.muted });
  });

  test("서명 대기 중이면 스위치가 값을 바꾸지 않는다", async () => {
    const onToggle = jest.fn();
    await render(<ServiceLimitCard {...base} onToggle={onToggle} toggleBusy />);
    await userEvent.press(screen.getByRole("switch"));
    expect(onToggle).not.toHaveBeenCalled();
  });

  test("스위치는 카드 버튼 안에 들어 있지 않다 (형제)", async () => {
    await render(<ServiceLimitCard {...base} />);
    const press = screen.getByTestId("service-limit-press");
    expect(screen.getByRole("switch").parent).not.toBe(press);
    expect(screen.getAllByRole("switch")).toHaveLength(1);
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
