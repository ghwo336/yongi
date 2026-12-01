import { render, screen, userEvent } from "@testing-library/react-native";
import { color, radius } from "../../tokens";
import { YongiNotice } from "./YongiNotice";

const base = { species: "flower" as const, title: "아직 다녀온 심부름이 없어용", desc: "대화에서 처음 시켜 보세요" };

describe("YongiNotice", () => {
  test("빈 상태: 제목이 header, 테두리 없음, 버튼을 누르면 콜백", async () => {
    const onPress = jest.fn();
    await render(<YongiNotice {...base} action={{ label: "시키러 가기", onPress }} />);
    expect(screen.getByRole("header")).toHaveTextContent("아직 다녀온 심부름이 없어용");
    expect(screen.getByTestId("yongi-notice")).not.toHaveStyle({ borderWidth: 1.5 });
    await userEvent.press(screen.getByRole("button", { name: "시키러 가기" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("설명과 버튼은 없으면 그리지 않는다", async () => {
    await render(<YongiNotice species="flower" title="지금 다녀오는 심부름이 없어용" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByText("대화에서 처음 시켜 보세요")).toBeNull();
  });

  test("멈춤: 테두리 1.5, 모서리 22, 용이가 흐리다", async () => {
    await render(<YongiNotice {...base} framed dim action={{ label: "다시 깨우기", onPress: jest.fn() }} />);
    expect(screen.getByTestId("yongi-notice")).toHaveStyle({ borderWidth: 1.5, borderColor: color.ink, borderRadius: radius.notice });
    expect(screen.getByTestId("yongi-avatar")).toHaveStyle({ opacity: 0.55 });
  });

  test("글자 버튼 하나 더", async () => {
    const onPress = jest.fn();
    await render(<YongiNotice {...base} framed action={{ label: "마저 멈추기", onPress: jest.fn() }} secondary={{ label: "다시 켜기", onPress }} />);
    await userEvent.press(screen.getByRole("button", { name: "다시 켜기" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("진행 중에는 버튼 콜백을 부르지 않는다", async () => {
    const onPress = jest.fn();
    await render(<YongiNotice {...base} action={{ label: "시키러 가기", onPress, busy: true }} />);
    await userEvent.press(screen.getByRole("button", { name: "시키러 가기" }));
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "시키러 가기" })).toBeBusy();
  });
});
