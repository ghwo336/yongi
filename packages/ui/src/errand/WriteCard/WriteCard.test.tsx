import { render, screen, userEvent } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color, radius, shadow } from "../../tokens";
import { WriteCard } from "./WriteCard";
import { EXPIRED_OPACITY } from "./WriteCard.styles";

const base = {
  service: { icon: "mail" as const, label: "Gmail로 보내기" },
  say: "이 메일 보낼까용?",
  fields: [
    { label: "받는 사람", value: "김팀장 외 3명" },
    { label: "제목", value: "송년회 장소 안내" },
  ],
  body: "안녕하세요, 송년회 장소 알려드려요.",
  foot: "내 Gmail 계정으로 보내져요",
  primary: { label: "보내기", onPress: jest.fn() },
  secondary: { label: "고칠래", onPress: jest.fn() },
};

describe("WriteCard", () => {
  beforeEach(() => jest.clearAllMocks());

  test("돈 카드와 다르다: 흰 바탕, 테두리 1 line, 그림자 input, 모서리 20", async () => {
    await render(<WriteCard {...base} />);
    const card = screen.getByTestId("write-card");
    expect(card).toHaveStyle({
      backgroundColor: color.bg,
      borderWidth: 1,
      borderColor: color.line,
      borderRadius: radius.card,
      shadowColor: shadow.input.color,
      paddingTop: 12,
      paddingHorizontal: 16,
      paddingBottom: 14,
      gap: 10,
    });
    expect(card).not.toHaveStyle({ backgroundColor: color.surface });
    expect(card.props.accessibilityRole).toBe("group");
  });

  test("머리, 용이 말, 줄, 본문 판, 아래 줄 순서로 있다", async () => {
    await render(<WriteCard {...base} />);
    expect(screen.getByText("Gmail로 보내기")).toHaveStyle({ color: color.muted, fontSize: 13 });
    expect(screen.getByTestId("icon-mail", HIDDEN)).toBeTruthy();
    expect(screen.getByText("이 메일 보낼까용?")).toBeTruthy();
    expect(screen.getAllByTestId("kv-row")).toHaveLength(2);
    expect(screen.getByText("받는 사람")).toBeTruthy();
    expect(screen.getByTestId("write-card-body")).toHaveStyle({ backgroundColor: color.surface, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 12 });
    expect(screen.getByText("내 Gmail 계정으로 보내져요")).toHaveStyle({ color: color.muted, fontSize: 12 });
  });

  test("금액 줄과 방패 줄이 없다", async () => {
    await render(<WriteCard {...base} />);
    expect(screen.queryByTestId("icon-shield", HIDDEN)).toBeNull();
    expect(screen.queryByTestId("panel")).toBeNull();
  });

  test("본문이 없으면 본문 판을 그리지 않는다", async () => {
    await render(<WriteCard {...base} body={undefined} />);
    expect(screen.queryByTestId("write-card-body")).toBeNull();
  });

  test("버튼 둘: 보내기는 검정, 고칠래는 흰 바탕에 테두리, 누르면 콜백", async () => {
    await render(<WriteCard {...base} />);
    await userEvent.press(screen.getByRole("button", { name: "보내기" }));
    await userEvent.press(screen.getByRole("button", { name: "고칠래" }));
    expect(base.primary.onPress).toHaveBeenCalledTimes(1);
    expect(base.secondary.onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "고칠래" })).toHaveStyle({ backgroundColor: color.bg, borderWidth: 1, borderColor: color.line });
    expect(screen.getByRole("button", { name: "보내기" })).toHaveStyle({ backgroundColor: color.ink });
  });

  test("보내는 중이면 눌리지 않는다", async () => {
    await render(<WriteCard {...base} primary={{ ...base.primary, busy: true }} />);
    await userEvent.press(screen.getByRole("button", { name: "보내기" }));
    expect(base.primary.onPress).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "보내기" })).toBeBusy();
  });

  test("보냄: 버튼 자리에 체크와 글", async () => {
    await render(<WriteCard {...base} life="used" usedLabel="보냈어요 · 오후 5:21" />);
    expect(screen.getByText("보냈어요 · 오후 5:21")).toBeTruthy();
    expect(screen.getByTestId("icon-check", HIDDEN)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("실패: 빨강 줄 위에 다시 보내기 버튼", async () => {
    await render(
      <WriteCard {...base} error="못 보냈어요. Gmail이 받지 않았어요." primary={{ label: "다시 보내기", onPress: jest.fn() }} />,
    );
    expect(screen.getByText("못 보냈어요. Gmail이 받지 않았어요.")).toHaveStyle({ color: color.danger });
    expect(screen.getByTestId("icon-alert", HIDDEN)).toBeTruthy();
    expect(screen.getByRole("button", { name: "다시 보내기" })).toBeTruthy();
  });

  test("지남: 투명도 0.5, 버튼 자리에 시계 14와 글", async () => {
    await render(<WriteCard {...base} life="expired" expiredLabel="시간이 지나 보내지 않았어요" />);
    expect(screen.getByTestId("write-card")).toHaveStyle({ opacity: EXPIRED_OPACITY });
    expect(screen.getByText("시간이 지나 보내지 않았어요")).toHaveStyle({ color: color.muted, fontSize: 13 });
    expect(screen.getByTestId("icon-clock", HIDDEN)).toHaveProp("width", 14);
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("보내는 중: 보내기만 busy, 고칠래는 비활성", async () => {
    await render(<WriteCard {...base} primary={{ ...base.primary, busy: true }} />);
    expect(screen.getByRole("button", { name: "보내기" })).toBeBusy();
    expect(screen.getByRole("button", { name: "고칠래" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "고칠래" })).not.toBeBusy();
    await userEvent.press(screen.getByRole("button", { name: "고칠래" }));
    expect(base.secondary.onPress).not.toHaveBeenCalled();
  });

  describe("받는 사람 (DR-81)", () => {
    const recipients = [
      { name: "김팀장", address: "kim@team.test", said: true },
      { name: "정산 담당", address: "pay-desk@mail-relay.test", said: false },
    ];
    const props = {
      ...base,
      fields: [{ label: "제목", value: "송년회 장소 안내" }],
      recipients,
      recipientsLabel: "받는 사람 2명",
      unsaidLabel: "내가 말하지 않은 주소",
    };

    test("줄이지 않고 이름과 주소를 줄마다 보인다", async () => {
      await render(<WriteCard {...props} />);
      expect(screen.getByText("받는 사람 2명")).toHaveStyle({ fontSize: 14, color: color.muted });
      expect(screen.getAllByTestId("write-card-recipient")).toHaveLength(2);
      expect(screen.getByText("김팀장")).toHaveStyle({ fontSize: 14 });
      expect(screen.getByText("kim@team.test")).toHaveStyle({ fontSize: 12, color: color.muted });
      expect(screen.getByText("pay-desk@mail-relay.test")).toBeTruthy();
      expect(screen.getByText("pay-desk@mail-relay.test").props.numberOfLines).toBeUndefined();
      expect(screen.getByText("kim@team.test").props.numberOfLines).toBeUndefined();
      expect(screen.queryByText(/외 \d+명/)).toBeNull();
      expect(screen.getAllByTestId("kv-row")).toHaveLength(1);
    });

    test("said가 거짓인 줄만 오른쪽 빨강 글이 붙는다", async () => {
      await render(<WriteCard {...props} />);
      expect(screen.getAllByText("내가 말하지 않은 주소")).toHaveLength(1);
      expect(screen.getByText("내가 말하지 않은 주소")).toHaveStyle({ color: color.danger, fontSize: 12 });
      expect(screen.getByLabelText("정산 담당, pay-desk@mail-relay.test, 내가 말하지 않은 주소")).toBeTruthy();
    });

    test("경고 줄은 warning이 있을 때 빨강으로 본문 아래에 나온다", async () => {
      await render(<WriteCard {...props} warning="내가 말하지 않은 주소가 있어요. 받는 사람이 맞는지 확인해 주세요." />);
      expect(screen.getByText("내가 말하지 않은 주소가 있어요. 받는 사람이 맞는지 확인해 주세요.")).toHaveStyle({ color: color.danger, fontSize: 13 });
      expect(screen.getByTestId("icon-alert", HIDDEN)).toHaveProp("width", 15);
    });

    test("warning이 없으면 경고 줄이 없다", async () => {
      await render(<WriteCard {...props} />);
      expect(screen.queryByTestId("write-card-warning")).toBeNull();
    });
  });

  describe("결과 모름 (DR-81)", () => {
    const unknownProps = {
      ...base,
      life: "unknown" as const,
      unknownLabel: "보냈는지 확인하지 못했어요. Gmail 보낸편지함에서 확인해 주세요.",
      primary: { label: "Gmail 열기", onPress: jest.fn() },
      secondary: { label: "알겠어", onPress: jest.fn() },
    };

    test("시계 15와 글, 버튼 둘 모두 흰 바탕 테두리, 다시 보내기 없다", async () => {
      await render(<WriteCard {...unknownProps} />);
      expect(screen.getByText(unknownProps.unknownLabel)).toHaveStyle({ color: color.muted, fontSize: 13 });
      expect(screen.getByTestId("icon-clock", HIDDEN)).toHaveProp("width", 15);
      expect(screen.getByRole("button", { name: "Gmail 열기" })).toHaveStyle({ backgroundColor: color.bg, borderWidth: 1, borderColor: color.line });
      expect(screen.getByRole("button", { name: "알겠어" })).toHaveStyle({ backgroundColor: color.bg, borderWidth: 1, borderColor: color.line });
      expect(screen.queryByRole("button", { name: /다시/ })).toBeNull();
    });

    test("누르면 각 콜백", async () => {
      await render(<WriteCard {...unknownProps} />);
      await userEvent.press(screen.getByRole("button", { name: "Gmail 열기" }));
      await userEvent.press(screen.getByRole("button", { name: "알겠어" }));
      expect(unknownProps.primary.onPress).toHaveBeenCalledTimes(1);
      expect(unknownProps.secondary.onPress).toHaveBeenCalledTimes(1);
    });
  });

  test("사진에서 읽음: foot 위에 image 14 + 12 / 17 muted 한 줄, 없으면 줄이 없다 (DR-86)", async () => {
    const note = "사진에서 읽었어요. 날짜와 시간이 맞는지 봐 주세요.";
    const { rerender } = await render(<WriteCard {...base} sourceNote={note} />);
    const source = screen.getByTestId("write-card-source");
    expect(screen.getByText(note)).toHaveStyle({ fontSize: 12, lineHeight: 17, color: color.muted });
    expect(screen.getByTestId("icon-image", HIDDEN).props.width).toBe(14);
    expect(source.props.accessibilityLabel).toBe(note);
    const card = screen.getByTestId("write-card");
    const order = card.children.map((child) => (typeof child === "object" && "props" in child ? child.props.testID : undefined));
    expect(order.indexOf("write-card-source")).toBeGreaterThan(-1);
    expect(order.indexOf("write-card-source")).toBeLessThan(order.length - 1);
    await rerender(<WriteCard {...base} />);
    expect(screen.queryByTestId("write-card-source")).toBeNull();
  });
});
