import { AccessibilityInfo, Platform } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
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

  describe("variant band (DR-67)", () => {
    test("끝에서 끝, 높이 40, 모서리 없음, 가운데, 아이콘 14, 글 13 / 600, ink 바탕", async () => {
      await render(<Banner variant="band" icon="offline" text="인터넷에 연결되어 있지 않아요" />);
      const banner = screen.getByTestId("banner");
      expect(banner).toHaveStyle({ height: 40, backgroundColor: color.ink, justifyContent: "center", paddingTop: 0 });
      expect(banner).not.toHaveStyle({ borderRadius: 14 });
      expect(screen.getByTestId("icon-offline", { includeHiddenElements: true }).props.width).toBe(14);
      expect(screen.getByText("인터넷에 연결되어 있지 않아요")).toHaveStyle({ fontSize: 13, color: color.bg });
    });

    test("높이는 40에 위 안전 영역을 더한다", async () => {
      await render(
        <SafeAreaInsetsContext.Provider value={{ top: 59, bottom: 34, left: 0, right: 0 }}>
          <Banner variant="band" text="가" />
        </SafeAreaInsetsContext.Provider>,
      );
      expect(screen.getByTestId("banner")).toHaveStyle({ height: 99, paddingTop: 59 });
    });

    test("card는 안전 영역을 더하지 않는다", async () => {
      await render(
        <SafeAreaInsetsContext.Provider value={{ top: 59, bottom: 34, left: 0, right: 0 }}>
          <Banner text="가" />
        </SafeAreaInsetsContext.Provider>,
      );
      expect(screen.getByTestId("banner")).toHaveStyle({ borderRadius: 14 });
    });
  });
});
