import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Platform } from "react-native";
import { fontFamilyFor } from "../../Text";
import { color } from "../../tokens";
import { SendNote } from "./SendNote";

describe("SendNote", () => {
  test("멈췄어요: 오른쪽 12 muted 글 한 줄, 위 말풍선과 사이 6", async () => {
    await render(<SendNote kind="stopped" label="멈췄어요" />);
    expect(screen.getByText("멈췄어요")).toHaveStyle({ fontSize: 12, lineHeight: 17, color: color.muted });
    expect(screen.getByTestId("send-note")).toHaveStyle({ alignSelf: "flex-end", marginTop: -10, paddingHorizontal: 6 });
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("답을 받지 못했어요: danger 경고 아이콘 + danger 글 + 12/600 ink 글자 버튼", async () => {
    await render(<SendNote kind="failed" label="답을 받지 못했어요" retryLabel="다시 보내기" onRetry={() => undefined} />);
    expect(screen.getByText("답을 받지 못했어요")).toHaveStyle({ color: color.danger, fontSize: 12 });
    expect(screen.getByText("다시 보내기")).toHaveStyle({ color: color.ink, fontFamily: fontFamilyFor("600"), fontSize: 12 });
    expect(screen.getByTestId("icon-alert", { includeHiddenElements: true })).toBeTruthy();
  });

  test("다시 보내기를 누르면 onRetry, 누름 영역은 44 (보이는 28 + 위아래 8)", async () => {
    const onRetry = jest.fn();
    await render(<SendNote kind="failed" label="답을 받지 못했어요" retryLabel="다시 보내기" onRetry={onRetry} />);
    const button = screen.getByRole("button", { name: "다시 보내기" });
    expect(button.props.hitSlop).toBe(8);
    await fireEvent.press(button);
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  test("끊김이면 다시 보내기가 비활성이라 눌러도 부르지 않는다", async () => {
    const onRetry = jest.fn();
    await render(<SendNote kind="failed" label="답을 받지 못했어요" retryLabel="다시 보내기" onRetry={onRetry} disabled />);
    expect(screen.getByRole("button", { name: "다시 보내기" })).toBeDisabled();
    await fireEvent.press(screen.getByRole("button", { name: "다시 보내기" }));
    expect(onRetry).not.toHaveBeenCalled();
  });

  test("failed는 나타날 때 한 번 읽어 준다 (iOS), stopped는 읽어 주지 않는다", async () => {
    const original = Platform.OS;
    Platform.OS = "ios";
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    announce.mockClear();
    await render(<SendNote kind="stopped" label="멈췄어요" />);
    expect(announce).not.toHaveBeenCalled();
    await render(<SendNote kind="failed" label="답을 받지 못했어요" retryLabel="다시 보내기" onRetry={() => undefined} />);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith("답을 받지 못했어요");
    announce.mockRestore();
    Platform.OS = original;
  });

  describe("fix (DR-94)", () => {
    const fixProps = { kind: "fix", label: "말이 너무 길어요. 2,000자까지 보낼 수 있어요", fixLabel: "고쳐 쓰기" } as const;

    test("이유는 danger 12 한 줄 (경고 아이콘), 그 아래 줄에 12/600 ink 글자 버튼. 다시 보내기는 없다", async () => {
      await render(<SendNote {...fixProps} onFix={() => undefined} />);
      expect(screen.getByText(fixProps.label)).toHaveStyle({ color: color.danger, fontSize: 12, lineHeight: 17 });
      expect(screen.getByText("고쳐 쓰기")).toHaveStyle({ color: color.ink, fontFamily: fontFamilyFor("600"), fontSize: 12, lineHeight: 17 });
      expect(screen.getByTestId("icon-alert", { includeHiddenElements: true })).toBeTruthy();
      expect(screen.queryByText("다시 보내기")).toBeNull();
      expect(screen.getAllByRole("button")).toHaveLength(1);
      expect(screen.getByTestId("send-note")).toHaveStyle({ alignSelf: "flex-end", marginTop: -10, paddingHorizontal: 6, alignItems: "flex-end", gap: 6 });
    });

    test("고쳐 쓰기를 누르면 onFix, 누름 영역 높이는 44 (글 17 + 위아래 13.5)", async () => {
      const onFix = jest.fn();
      await render(<SendNote {...fixProps} onFix={onFix} />);
      const button = screen.getByRole("button", { name: "고쳐 쓰기" });
      expect(button.props.hitSlop).toMatchObject({ top: 13.5, bottom: 13.5 });
      expect(17 + button.props.hitSlop.top + button.props.hitSlop.bottom).toBe(44);
      await fireEvent.press(button);
      expect(onFix).toHaveBeenCalledTimes(1);
    });

    test("글자 버튼이라 누르는 동안 투명도 0.6 (크기는 그대로)", async () => {
      await render(<SendNote {...fixProps} onFix={() => undefined} />);
      const button = screen.getByRole("button", { name: "고쳐 쓰기" });
      expect(button).not.toHaveStyle({ opacity: 0.6 });
      await act(async () => {
        await fireEvent(button, "responderGrant", { nativeEvent: { touches: [], changedTouches: [], target: 1, timestamp: 0 }, persist: () => undefined });
      });
      expect(screen.getByRole("button", { name: "고쳐 쓰기" })).toHaveStyle({ opacity: 0.6 });
    });

    test("나타날 때 이유를 한 번 읽어 준다 (iOS)", async () => {
      const original = Platform.OS;
      Platform.OS = "ios";
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
      announce.mockClear();
      await render(<SendNote {...fixProps} onFix={() => undefined} />);
      expect(announce).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledWith(fixProps.label);
      announce.mockRestore();
      Platform.OS = original;
    });
  });

  test("다시 보내기도 글자 버튼이라 누르는 동안 투명도 0.6 (DR-94)", async () => {
    await render(<SendNote kind="failed" label="답을 받지 못했어요" retryLabel="다시 보내기" onRetry={() => undefined} />);
    const button = screen.getByRole("button", { name: "다시 보내기" });
    await act(async () => {
      await fireEvent(button, "responderGrant", { nativeEvent: { touches: [], changedTouches: [], target: 1, timestamp: 0 }, persist: () => undefined });
    });
    expect(screen.getByRole("button", { name: "다시 보내기" })).toHaveStyle({ opacity: 0.6 });
  });
});
