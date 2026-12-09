import { fireEvent, render, screen } from "@testing-library/react-native";
import { color } from "../../tokens";
import { NoticeRow } from "./NoticeRow";

describe("NoticeRow", () => {
  test("회색 바탕, 모서리 20, 가로 줄", async () => {
    await render(<NoticeRow text="기기 설정에서 알림이 꺼져 있어요" actionLabel="설정 열기" onAction={() => {}} />);
    expect(screen.getByTestId("notice-row")).toHaveStyle({
      backgroundColor: color.surface,
      borderRadius: 20,
      flexDirection: "row",
      paddingLeft: 16,
      paddingRight: 12,
    });
    expect(screen.getByText("기기 설정에서 알림이 꺼져 있어요")).toBeTruthy();
  });

  test("글 15 (DR-71)", async () => {
    await render(<NoticeRow text="안내" actionLabel="설정 열기" onAction={() => {}} />);
    expect(screen.getByText("안내")).toHaveStyle({ fontSize: 15 });
  });

  test("버튼을 누르면 onAction", async () => {
    const onAction = jest.fn();
    await render(<NoticeRow text="안내" actionLabel="설정 열기" onAction={onAction} />);
    await fireEvent.press(screen.getByRole("button", { name: "설정 열기" }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});
