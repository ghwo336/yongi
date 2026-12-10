import { render, screen, userEvent } from "@testing-library/react-native";
import { fontFamilyFor } from "../../Text";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { QuoteCard } from "./QuoteCard";

const base = {
  head: "별용이가 물어봤어요 · 에어팟 프로 2세대",
  peerSpecies: "star",
  text: "혹시 정품 영수증도 같이 주실 수 있나요?",
  replyLabel: "답하기",
  onReply: () => undefined,
} as const;

describe("QuoteCard", () => {
  test("흰 바탕, 선 테두리 1, 모서리 20, 안쪽 12 14, 너비 300", async () => {
    await render(<QuoteCard {...base} />);
    expect(screen.getByTestId("quote-card")).toHaveStyle({
      backgroundColor: color.bg,
      borderColor: color.line,
      borderWidth: 1,
      borderRadius: 20,
      paddingVertical: 12,
      paddingHorizontal: 14,
      width: 300,
      gap: 8,
    });
  });

  test("머리 줄 12 muted, 본문 15/22 ink, 왼쪽 막대 3 (line 색)", async () => {
    await render(<QuoteCard {...base} />);
    expect(screen.getByText(base.head)).toHaveStyle({ fontSize: 12, color: color.muted });
    expect(screen.getByText(base.text)).toHaveStyle({ fontSize: 15, lineHeight: 22, color: color.ink });
    expect(screen.getByTestId("quote-bar")).toHaveStyle({ width: 3, borderRadius: 2, backgroundColor: color.line });
    expect(screen.getByTestId("yongi-avatar", HIDDEN)).toBeTruthy();
  });

  test("머리 줄과 본문은 한 덩어리로 읽고 답하기는 따로 버튼이다", async () => {
    await render(<QuoteCard {...base} />);
    expect(screen.getByLabelText("별용이가 물어봤어요, 에어팟 프로 2세대. 혹시 정품 영수증도 같이 주실 수 있나요?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "답하기" })).toBeTruthy();
  });

  test("답하기: ink 알약 36, 왼쪽 정렬, reply 아이콘 16, 누르면 onReply, 눌림 영역은 44 이상", async () => {
    const onReply = jest.fn();
    await render(<QuoteCard {...base} onReply={onReply} />);
    const button = screen.getByRole("button", { name: "답하기" });
    expect(button).toHaveStyle({ height: 36, borderRadius: 18, backgroundColor: color.ink, alignSelf: "flex-start", paddingHorizontal: 14 });
    expect(button.props.hitSlop).toBe(4);
    expect(36 + 4 * 2).toBeGreaterThanOrEqual(44);
    expect(screen.getByTestId("icon-reply", HIDDEN).props.width).toBe(16);
    expect(screen.getByText("답하기")).toHaveStyle({ fontSize: 14, fontFamily: fontFamilyFor("600"), color: color.bg });
    await userEvent.press(button);
    expect(onReply).toHaveBeenCalledTimes(1);
  });

  test("답함이면 버튼 자리가 check(13, good, 선 2.2) + 12 muted 글이고 답하기는 없다", async () => {
    await render(<QuoteCard {...base} status="answered" statusLabel="답을 별용이에게 전했어요" />);
    expect(screen.queryByRole("button", { name: "답하기" })).toBeNull();
    expect(screen.getByText("답을 별용이에게 전했어요")).toHaveStyle({ fontSize: 12, color: color.muted });
    const check = screen.getByTestId("icon-check", HIDDEN);
    expect(check.props.width).toBe(13);
    expect(check.props.stroke).toBe(color.good);
    expect(check.props.strokeWidth).toBe(2.2);
    expect(screen.getByLabelText("답을 별용이에게 전했어요")).toBeTruthy();
  });

  test("닫힘이면 버튼 자리가 clock(13, muted, 선 1.8) + 12 muted 글이고 답하기는 없다. 본문과 얼굴은 그대로 (DR-105)", async () => {
    await render(<QuoteCard {...base} status="closed" statusLabel="물음이 닫혔어요. 답하지 않아도 돼요" />);
    expect(screen.queryByRole("button", { name: "답하기" })).toBeNull();
    expect(screen.queryByTestId("icon-check", HIDDEN)).toBeNull();
    expect(screen.getByText("물음이 닫혔어요. 답하지 않아도 돼요")).toHaveStyle({ fontSize: 12, color: color.muted });
    const clock = screen.getByTestId("icon-clock", HIDDEN);
    expect(clock.props.width).toBe(13);
    expect(clock.props.stroke).toBe(color.muted);
    expect(clock.props.strokeWidth).toBe(1.8);
    expect(screen.getByLabelText("물음이 닫혔어요. 답하지 않아도 돼요")).toBeTruthy();
    expect(screen.getByText(base.text)).toBeTruthy();
    expect(screen.getByTestId("yongi-avatar", HIDDEN)).toBeTruthy();
  });

  test("open이면 상태 글이 있어도 답하기 버튼이다", async () => {
    await render(<QuoteCard {...base} status="open" statusLabel="안 보인다" />);
    expect(screen.getByRole("button", { name: "답하기" })).toBeTruthy();
    expect(screen.queryByText("안 보인다")).toBeNull();
  });

  test("긴 물음은 300자에서 자른다 (코드 포인트)", async () => {
    await render(<QuoteCard {...base} text={"가".repeat(400)} />);
    expect(screen.getByText("가".repeat(300))).toBeTruthy();
    expect(screen.queryByText("가".repeat(301))).toBeNull();
  });
});
