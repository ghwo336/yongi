import { render, screen, userEvent } from "@testing-library/react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { color, radius } from "../../tokens";
import { fontFamilyFor } from "../../Text";
import { WebHelpBar } from "./WebHelpBar";

const base = {
  state: "ask" as const,
  myTaskLabel: "내가 할 일",
  myTask: "로그인하고 주문 목록을 열어 주세요",
  yongiTaskLabel: "꽃용이가 할 일",
  yongiTask: "보여 준 화면에서 배송 상황을 정리해요",
  action: { label: "이 화면 보여 주기", onPress: jest.fn() },
};

describe("WebHelpBar", () => {
  beforeEach(() => jest.clearAllMocks());

  test("흰 바탕, 위 모서리 24, 안쪽 16/20, 사이 14, 위로 그림자", async () => {
    await render(<WebHelpBar {...base} />);
    expect(screen.getByTestId("web-help-bar")).toHaveStyle({
      backgroundColor: color.bg,
      borderTopLeftRadius: radius.helpBar,
      borderTopRightRadius: radius.helpBar,
      paddingTop: 16,
      paddingHorizontal: 20,
      gap: 14,
      shadowOffset: { width: 0, height: -4 },
      shadowColor: "rgba(30,35,32,0.08)",
    });
  });

  test("아래 여백은 안전 영역, 모르면 34", async () => {
    await render(<WebHelpBar {...base} />);
    expect(screen.getByTestId("web-help-bar")).toHaveStyle({ paddingBottom: 34 });
    await render(
      <SafeAreaInsetsContext.Provider value={{ top: 0, bottom: 20, left: 0, right: 0 }}>
        <WebHelpBar {...base} />
      </SafeAreaInsetsContext.Provider>,
    );
    expect(screen.getByTestId("web-help-bar")).toHaveStyle({ paddingBottom: 20 });
  });

  test("할 일 두 줄: 이름 12/600 회색, 글 15/22", async () => {
    await render(<WebHelpBar {...base} />);
    expect(screen.getByText("내가 할 일")).toHaveStyle({ fontSize: 12, color: color.muted, fontFamily: fontFamilyFor("600") });
    expect(screen.getByText(base.myTask)).toHaveStyle({ fontSize: 15, lineHeight: 22, color: color.ink });
    expect(screen.getByLabelText("꽃용이가 할 일, 보여 준 화면에서 배송 상황을 정리해요")).toBeTruthy();
  });

  test("버튼은 54 높이 (DR-66), 누르면 콜백. 보내는 중, 비활성은 누르지 않는다", async () => {
    await render(<WebHelpBar {...base} />);
    const button = screen.getByRole("button", { name: "이 화면 보여 주기" });
    expect(button).toHaveStyle({ height: 54 });
    await userEvent.press(button);
    expect(base.action.onPress).toHaveBeenCalledTimes(1);
    await render(<WebHelpBar {...base} action={{ ...base.action, busy: true }} />);
    await userEvent.press(screen.getByRole("button", { name: "이 화면 보여 주기" }));
    expect(base.action.onPress).toHaveBeenCalledTimes(1);
  });

  test("읽을 글 없음 줄은 띠 맨 위 할 일 위에 회색 13, 버튼은 그대로", async () => {
    await render(<WebHelpBar {...base} note="이 화면에서 읽을 글이 없어요." />);
    expect(screen.getByText("이 화면에서 읽을 글이 없어요.")).toHaveStyle({ fontSize: 13, color: color.muted });
    const bar = screen.toJSON() as { children: { type: string; children: unknown[] }[] };
    expect(bar.children[0]).toMatchObject({ type: "Text", children: ["이 화면에서 읽을 글이 없어요."] });
    expect(screen.getByRole("button", { name: "이 화면 보여 주기" })).toBeEnabled();
  });

  test("보낸 뒤: 체크, 제목 15/600, 설명 13 회색, 할 일 줄이 없다, live region", async () => {
    await render(
      <WebHelpBar {...base} state="shared" sharedTitle="이 화면 글만 보냈어요" sharedDesc="비밀번호와 로그인 정보는 보내지 않아요." action={{ label: "대화로 돌아가기", onPress: jest.fn() }} />,
    );
    expect(screen.getByTestId("web-help-check")).toBeTruthy();
    expect(screen.getByText("이 화면 글만 보냈어요")).toHaveStyle({ fontSize: 15, fontFamily: fontFamilyFor("600") });
    expect(screen.getByText("비밀번호와 로그인 정보는 보내지 않아요.")).toHaveStyle({ fontSize: 13, color: color.muted });
    expect(screen.queryByText("내가 할 일")).toBeNull();
    expect(screen.getByTestId("web-help-shared").props.accessibilityLiveRegion).toBe("polite");
    expect(screen.getByRole("button", { name: "대화로 돌아가기" })).toBeTruthy();
  });
});
