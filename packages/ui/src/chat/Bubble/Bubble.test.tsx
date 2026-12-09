import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo, Platform, Text } from "react-native";
import { color, lineHeight, species } from "../../tokens";
import { Bubble } from "./Bubble";
import { WAITING_HEIGHT } from "./Bubble.styles";

describe("Bubble", () => {
  test("나는 오른쪽 accent 바탕 흰 글자", async () => {
    await render(<Bubble from="me" text="점심 시켜 줘" speakerLabel="나" />);
    expect(screen.getByTestId("bubble")).toHaveStyle({ backgroundColor: species.flower.accent });
    expect(screen.getByText("점심 시켜 줘")).toHaveStyle({ color: color.bg });
  });

  test("용이는 왼쪽 surface 바탕", async () => {
    await render(<Bubble from="yongi" text="안녕하세용" speakerLabel="꽃용이" />);
    expect(screen.getByTestId("bubble")).toHaveStyle({ backgroundColor: color.surface });
  });

  test("width를 주면 글이 짧아도 그 너비로 고정, 안 주면 최대 너비만 (평가 말풍선 280)", async () => {
    await render(<Bubble from="yongi" text="어땠어용?" speakerLabel="꽃용이" width={280} inset={{ right: 12, bottom: 12 }} />);
    expect(screen.getByTestId("bubble")).toHaveStyle({ width: 280, paddingRight: 12, paddingBottom: 12 });
  });

  test("width를 안 주면 너비 고정이 없다", async () => {
    await render(<Bubble from="yongi" text="안녕하세용" speakerLabel="꽃용이" />);
    expect(screen.getByTestId("bubble")).toHaveStyle({ maxWidth: 300 });
    expect(screen.getByTestId("bubble")).not.toHaveStyle({ width: 280 });
  });

  test("읽을 때 speakerLabel이 앞에 붙는다", async () => {
    await render(<Bubble from="yongi" text="안녕하세용" speakerLabel="꽃용이" />);
    expect(screen.getByLabelText("꽃용이: 안녕하세용")).toBeTruthy();
  });

  test("글을 그대로 보인다 (마크다운 안 함)", async () => {
    await render(<Bubble from="yongi" text="**굵게** 아님" speakerLabel="꽃용이" />);
    expect(screen.getByText("**굵게** 아님")).toBeTruthy();
  });

  test("안에 부품과 아래 작은 글", async () => {
    await render(
      <Bubble from="me" text="가" speakerLabel="나" footnote="가게에 전했어요">
        <Text>부품</Text>
      </Bubble>,
    );
    expect(screen.getByText("부품")).toBeTruthy();
    expect(screen.getByText("가게에 전했어요")).toHaveStyle({ fontSize: 12, color: color.muted });
  });

  describe("reveal (타이핑)", () => {
    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
    });

    test("0.5초 안에 글이 다 드러나고, 처음부터 전체 글이 자리를 잡는다", async () => {
      jest.useFakeTimers();
      jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
      const text = "예약 가능한 시간을 찾아봤어요. 저녁 일곱 시가 제일 좋아요.";
      await render(<Bubble from="yongi" text={text} speakerLabel="꽃용이" reveal />);
      expect(screen.getByLabelText(`꽃용이: ${text}`)).toBeTruthy();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(250);
      });
      const mid = screen.getByLabelText(`꽃용이: ${text}`);
      expect(String(mid.props.children[0]).length).toBeGreaterThan(0);
      expect(String(mid.props.children[0]).length).toBeLessThan(text.length);
      await act(async () => {
        await jest.advanceTimersByTimeAsync(300);
      });
      expect(screen.getByText(text)).toBeTruthy();
    });

    test("동작 줄이기면 즉시 전체", async () => {
      jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(true);
      await render(<Bubble from="yongi" text="바로 보여요" speakerLabel="꽃용이" reveal />);
      expect(await screen.findByText("바로 보여요")).toBeTruthy();
    });

    test("reveal이 없으면 처음부터 전체", async () => {
      await render(<Bubble from="yongi" text="그대로" speakerLabel="꽃용이" />);
      expect(screen.getByText("그대로")).toBeTruthy();
    });

    test("끝났을 때 완성된 글을 한 번만 읽어 준다 (iOS)", async () => {
      jest.useFakeTimers();
      const platform = Platform.OS;
      Platform.OS = "ios";
      jest.spyOn(AccessibilityInfo, "isReduceMotionEnabled").mockResolvedValue(false);
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
      announce.mockClear();
      await render(<Bubble from="yongi" text="안녕하세용 반가워요" speakerLabel="꽃용이" reveal />);
      expect(announce).not.toHaveBeenCalled();
      await act(async () => {
        await jest.advanceTimersByTimeAsync(700);
      });
      expect(announce).toHaveBeenCalledTimes(1);
      expect(announce).toHaveBeenCalledWith("꽃용이: 안녕하세용 반가워요");
      Platform.OS = platform;
    });
  });

  test("waiting: 글 없이 점 8 x 3 꽃색만, 안쪽 18 18, 높이 44, surface 바탕 (DR-94)", async () => {
    await render(<Bubble from="yongi" text="" speakerLabel="꽃용이" waiting waitingLabel="꽃용이가 답을 쓰는 중" />);
    expect(screen.getByTestId("bubble-waiting")).toHaveStyle({ backgroundColor: color.surface, paddingVertical: 18, paddingHorizontal: 18, height: 44 });
    const dots = screen.getAllByTestId("pulse-dot", { includeHiddenElements: true });
    expect(dots).toHaveLength(3);
    expect(dots[0]).toHaveStyle({ width: 8, height: 8, backgroundColor: species.flower.accent });
    expect(screen.queryByTestId("bubble")).toBeNull();
    expect(screen.getByLabelText("꽃용이가 답을 쓰는 중")).toBeTruthy();
  });

  test("waiting 높이 44는 한 줄 글 말풍선(위아래 11 + 줄 22)과 같다 (DR-94: 점이 글로 바뀔 때 튀지 않는다)", async () => {
    expect(WAITING_HEIGHT).toBe(11 + lineHeight.body + 11);
    expect(18 + 8 + 18).toBe(WAITING_HEIGHT); // 안쪽 18 + 점 8 + 안쪽 18
  });

  test("waiting이 나타날 때 한 번 읽어 준다 (iOS)", async () => {
    const original = Platform.OS;
    Platform.OS = "ios";
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    announce.mockClear();
    const view = await render(<Bubble from="yongi" text="" speakerLabel="꽃용이" waiting waitingLabel="꽃용이가 답을 쓰는 중" />);
    expect(announce).toHaveBeenCalledTimes(1);
    expect(announce).toHaveBeenCalledWith("꽃용이가 답을 쓰는 중");
    await view.rerender(<Bubble from="yongi" text="" speakerLabel="꽃용이" waiting waitingLabel="꽃용이가 답을 쓰는 중" />);
    expect(announce).toHaveBeenCalledTimes(1);
    announce.mockRestore();
    Platform.OS = original;
  });

  test("waiting을 끄면 같은 부품이 글 말풍선이 된다", async () => {
    const view = await render(<Bubble from="yongi" text="" speakerLabel="꽃용이" waiting />);
    await view.rerender(<Bubble from="yongi" text="네용" speakerLabel="꽃용이" />);
    expect(screen.getByText("네용")).toBeTruthy();
    expect(screen.queryByTestId("bubble-waiting")).toBeNull();
  });
});
