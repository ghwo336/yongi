import { render, screen, userEvent } from "@testing-library/react-native";
import { color, species } from "../../tokens";
import { Switch } from "./Switch";

const toggle = () => screen.getByRole("switch", { name: "예약 서비스 권한" });

describe("Switch", () => {
  test("켜져 있으면 끄라고 알린다", async () => {
    const onChange = jest.fn();
    await render(<Switch value onChange={onChange} label="예약 서비스 권한" />);
    expect(toggle()).toBeChecked();
    await userEvent.press(toggle());
    expect(onChange).toHaveBeenCalledWith(false);
  });

  test("꺼져 있으면 켜라고 알린다", async () => {
    const onChange = jest.fn();
    await render(<Switch value={false} onChange={onChange} label="예약 서비스 권한" />);
    expect(toggle()).not.toBeChecked();
    await userEvent.press(toggle());
    expect(onChange).toHaveBeenCalledWith(true);
  });

  test("비활성과 진행 중에는 값을 바꾸지 않는다", async () => {
    const onChange = jest.fn();
    await render(<Switch value onChange={onChange} label="예약 서비스 권한" disabled />);
    await userEvent.press(toggle());
    await render(<Switch value onChange={onChange} label="커피 구독 권한" busy />);
    await userEvent.press(screen.getByRole("switch", { name: "커피 구독 권한" }));
    expect(onChange).not.toHaveBeenCalled();
  });

  test("켬은 종 강조색, 끔은 switchOff", async () => {
    await render(<Switch value onChange={() => undefined} label="가" />);
    expect(screen.getByTestId("switch-track")).toHaveStyle({ backgroundColor: species.flower.accent });
    await render(<Switch value={false} onChange={() => undefined} label="나" />);
    expect(screen.getByTestId("switch-track")).toHaveStyle({ backgroundColor: color.switchOff });
  });

  test("진행 중이면 트랙에 busy를 넘긴다 (모양은 그대로)", async () => {
    await render(<Switch value onChange={() => undefined} label="가" busy />);
    expect(screen.getByTestId("switch-track").props.accessibilityState).toEqual({ busy: true });
    expect(screen.getByTestId("switch-track")).toHaveStyle({ backgroundColor: species.flower.accent });
  });
});
