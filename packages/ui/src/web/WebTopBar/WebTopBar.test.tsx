import { render, screen, userEvent } from "@testing-library/react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { HIDDEN } from "../../testing";
import { color, radius } from "../../tokens";
import { fontFamilyFor } from "../../Text";
import { WebTopBar } from "./WebTopBar";
import { HELPER_SIZE } from "./WebTopBar.styles";

const props = {
  closeLabel: "끝내기",
  host: "shop.test",
  species: "flower" as const,
  helping: "꽃용이가 돕는 중",
  privacy: "비밀번호는 용이에게 가지 않아요",
  onClose: jest.fn(),
};

describe("WebTopBar", () => {
  beforeEach(() => jest.clearAllMocks());

  test("흰 바탕, 아래 선 1 line, 위 여백은 안전 영역", async () => {
    await render(
      <SafeAreaInsetsContext.Provider value={{ top: 52, bottom: 34, left: 0, right: 0 }}>
        <WebTopBar {...props} />
      </SafeAreaInsetsContext.Provider>,
    );
    expect(screen.getByTestId("web-top-bar")).toHaveStyle({ backgroundColor: color.bg, borderBottomWidth: 1, borderBottomColor: color.line, paddingTop: 52, paddingBottom: 10 });
  });

  test("끝내기는 15/600, 최소 폭 64, 높이 44, 누르면 콜백", async () => {
    await render(<WebTopBar {...props} />);
    const close = screen.getByRole("button", { name: "끝내기" });
    expect(close).toHaveStyle({ minWidth: 64, height: 44 });
    expect(screen.getByText("끝내기")).toHaveStyle({ fontSize: 15, fontFamily: fontFamilyFor("600") });
    await userEvent.press(close);
    expect(props.onClose).toHaveBeenCalledTimes(1);
  });

  test("주소는 header, 자물쇠 15 회색, 한 줄 말줄임", async () => {
    await render(<WebTopBar {...props} />);
    const host = screen.getByRole("header", { name: "shop.test" });
    expect(host.props.numberOfLines).toBe(1);
    expect(host).toHaveStyle({ fontSize: 15, fontFamily: fontFamilyFor("600") });
    expect(screen.getByTestId("icon-lock", HIDDEN).props.width).toBe(15);
  });

  test("안내 판: surface, 모서리 14, 안쪽 8/12, 두 줄을 한 번에 읽는다", async () => {
    await render(<WebTopBar {...props} />);
    expect(screen.getByTestId("web-top-bar-notice")).toHaveStyle({ backgroundColor: color.surface, borderRadius: radius.field, paddingVertical: 8, paddingHorizontal: 12 });
    expect(HELPER_SIZE).toBe(24);
    expect(screen.getByText("꽃용이가 돕는 중")).toHaveStyle({ fontSize: 13 });
    expect(screen.getByText("비밀번호는 용이에게 가지 않아요")).toHaveStyle({ fontSize: 12, color: color.muted });
    expect(screen.getByLabelText("꽃용이가 돕는 중, 비밀번호는 용이에게 가지 않아요")).toBeTruthy();
  });
});
