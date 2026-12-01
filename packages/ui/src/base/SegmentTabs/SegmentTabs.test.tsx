import { render, screen, userEvent } from "@testing-library/react-native";
import { SegmentTabs } from "./SegmentTabs";

const items = [
  { key: "all", label: "전체" },
  { key: "doing", label: "하는 중" },
];

describe("SegmentTabs", () => {
  test("탭 목록이고 지금 탭이 선택으로 읽힌다", async () => {
    await render(<SegmentTabs items={items} active="doing" onChange={() => undefined} />);
    expect(screen.getByTestId("segment-tabs").props.accessibilityRole).toBe("tablist");
    expect(screen.getByRole("tab", { name: "하는 중" })).toBeSelected();
    expect(screen.getByRole("tab", { name: "전체" })).not.toBeSelected();
  });

  test("누르면 key를 알린다", async () => {
    const onChange = jest.fn();
    await render(<SegmentTabs items={items} active="all" onChange={onChange} />);
    await userEvent.press(screen.getByRole("tab", { name: "하는 중" }));
    expect(onChange).toHaveBeenCalledWith("doing");
  });
});
