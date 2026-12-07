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

  test("지남: 투명도 0.5, 버튼 없음", async () => {
    await render(<WriteCard {...base} life="expired" />);
    expect(screen.getByTestId("write-card")).toHaveStyle({ opacity: EXPIRED_OPACITY });
    expect(screen.queryByRole("button")).toBeNull();
  });
});
