import { AccessibilityInfo, Platform } from "react-native";
import { render, screen } from "@testing-library/react-native";
import { color, size } from "../../tokens";
import { Banner } from "./Banner";

describe("Banner", () => {
  test("나타날 때 글을 읽어 준다", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    await render(<Banner icon="offline" text="인터넷이 끊겼어요" />);
    expect(announce).toHaveBeenCalledWith("인터넷이 끊겼어요");
    expect(screen.getByTestId("banner").props.accessibilityLiveRegion).toBe("polite");
    announce.mockRestore();
  });

  test("검정 띠", async () => {
    await render(<Banner text="가" />);
    expect(screen.getByTestId("banner")).toHaveStyle({ backgroundColor: color.ink });
  });

  test("아이콘은 토큰 크기 18", async () => {
    await render(<Banner icon="offline" text="가" />);
    expect(screen.getByTestId("icon-offline", { includeHiddenElements: true }).props.width).toBe(size.icon[3]);
  });

  test("Android는 announce 없이 live region만", async () => {
    const restore = jest.replaceProperty(Platform, "OS", "android");
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    announce.mockClear();
    await render(<Banner text="가" />);
    expect(announce).not.toHaveBeenCalled();
    expect(screen.getByTestId("banner").props.accessibilityLiveRegion).toBe("polite");
    announce.mockRestore();
    restore.restore();
  });
});
