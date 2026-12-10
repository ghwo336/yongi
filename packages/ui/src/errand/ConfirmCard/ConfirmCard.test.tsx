import { render, screen, userEvent } from "@testing-library/react-native";
import { StyleSheet, Text } from "react-native";
import { HIDDEN } from "../../testing";
import { color, radius } from "../../tokens";
import { ConfirmCard } from "./ConfirmCard";
import { EXPIRED_OPACITY } from "./ConfirmCard.styles";

const base = { say: "다녀올까용?", primary: { label: "다녀와", onPress: jest.fn() }, secondary: { label: "그만둘래", onPress: jest.fn() } };

describe("ConfirmCard", () => {
  beforeEach(() => jest.clearAllMocks());

  test("껍데기와 용이 말, 흰 판 안 children", async () => {
    await render(
      <ConfirmCard {...base}>
        <Text>합계 9,500원</Text>
      </ConfirmCard>,
    );
    expect(screen.getByTestId("confirm-card")).toHaveStyle({ backgroundColor: color.surface, borderRadius: radius.card });
    expect(screen.getByText("다녀올까용?")).toBeTruthy();
    expect(screen.getByTestId("panel")).toHaveStyle({ backgroundColor: color.bg });
    expect(screen.getByText("합계 9,500원")).toBeTruthy();
    expect(screen.getByTestId("confirm-card").props.accessibilityRole).toBe("group");
  });

  test("children이 없으면 흰 판을 그리지 않는다", async () => {
    await render(<ConfirmCard {...base} />);
    expect(screen.queryByTestId("panel")).toBeNull();
  });

  test("버튼 하나, 씀, 지남은 최대 너비(320)까지 꽉 차고 버튼 둘은 내용 너비", async () => {
    await render(<ConfirmCard say="x" secondary={{ label: "알겠어", onPress: jest.fn() }} />);
    expect(screen.getByTestId("confirm-card")).toHaveStyle({ width: "100%", maxWidth: 320 });
    await screen.rerender(<ConfirmCard {...base} />);
    expect(screen.getByTestId("confirm-card")).not.toHaveStyle({ width: "100%" });
    await screen.rerender(<ConfirmCard {...base} life="used" usedLabel="다녀와" />);
    expect(screen.getByTestId("confirm-card")).toHaveStyle({ width: "100%" });
  });

  test("버튼을 누르면 각 콜백", async () => {
    await render(<ConfirmCard {...base} />);
    await userEvent.press(screen.getByRole("button", { name: "다녀와" }));
    await userEvent.press(screen.getByRole("button", { name: "그만둘래" }));
    expect(base.primary.onPress).toHaveBeenCalledTimes(1);
    expect(base.secondary.onPress).toHaveBeenCalledTimes(1);
  });

  test("보조 먼저면 보조 버튼이 앞에 온다", async () => {
    await render(<ConfirmCard {...base} order="secondary-first" />);
    const labels = screen.getAllByRole("button").map((button) => button.props.accessibilityLabel);
    expect(labels).toEqual(["그만둘래", "다녀와"]);
  });

  test("보조 하나만 있어도 그려지고 눌린다", async () => {
    const onPress = jest.fn();
    await render(<ConfirmCard say="알려요" secondary={{ label: "알겠어", onPress }} />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await userEvent.press(screen.getByRole("button", { name: "알겠어" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("진행 중과 비활성에서는 콜백을 부르지 않는다", async () => {
    const onPrimary = jest.fn();
    const onSecondary = jest.fn();
    await render(
      <ConfirmCard
        say="x"
        primary={{ label: "다녀와", onPress: onPrimary, busy: true }}
        secondary={{ label: "그만둘래", onPress: onSecondary, disabled: true }}
      />,
    );
    await userEvent.press(screen.getByRole("button", { name: "다녀와" }));
    await userEvent.press(screen.getByRole("button", { name: "그만둘래" }));
    expect(onPrimary).not.toHaveBeenCalled();
    expect(onSecondary).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "다녀와" })).toBeBusy();
    expect(screen.getByRole("button", { name: "그만둘래" })).toBeDisabled();
  });

  test("씀: 버튼 대신 체크와 누른 버튼 글", async () => {
    await render(<ConfirmCard {...base} life="used" usedLabel="다녀와" />);
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByTestId("icon-check", HIDDEN)).toBeTruthy();
    expect(screen.getByLabelText("다녀와")).toBeTruthy();
  });

  test("지남: 투명도 0.5, 시계와 지난 글, 버튼 없음", async () => {
    await render(<ConfirmCard {...base} life="expired" expiredLabel="시간이 지났어요" />);
    expect(screen.getByTestId("confirm-card")).toHaveStyle({ opacity: EXPIRED_OPACITY });
    expect(screen.getByTestId("icon-clock", HIDDEN)).toBeTruthy();
    expect(screen.getByText("시간이 지났어요")).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  test("서명 취소 글은 버튼 아래, 살아 있을 때만", async () => {
    await render(<ConfirmCard {...base} signCancelNote="파우치에서 취소했어요" />);
    expect(screen.getByText("파우치에서 취소했어요")).toBeTruthy();
    await screen.rerender(<ConfirmCard {...base} life="used" usedLabel="다녀와" signCancelNote="파우치에서 취소했어요" />);
    expect(screen.queryByText("파우치에서 취소했어요")).toBeNull();
  });

  test("판 밖 note가 그려진다", async () => {
    await render(<ConfirmCard {...base} note={<Text>판 밖 문장</Text>} />);
    expect(screen.getByText("판 밖 문장")).toBeTruthy();
  });

  test("media는 용이 말과 흰 판 사이에 그려진다", async () => {
    await render(
      <ConfirmCard say="사진 고마워용" media={<Text>사진 줄</Text>}>
        <Text>줄</Text>
      </ConfirmCard>,
    );
    const order = JSON.stringify(screen.toJSON());
    expect(order.indexOf("사진 고마워용")).toBeLessThan(order.indexOf("사진 줄"));
    expect(order.indexOf("사진 줄")).toBeLessThan(order.indexOf('"줄"'));
  });

  test("media가 없으면 아무것도 더하지 않는다", async () => {
    await render(<ConfirmCard say="말" />);
    expect(screen.queryByText("사진 줄")).toBeNull();
  });

  test("버튼 칸은 글자 크기를 기준으로 남는 폭을 나눈다 (기준 0이면 글에 맞춰 줄어든 껍데기에서 버튼 글이 잘렸다)", async () => {
    await render(<ConfirmCard {...base} />);
    const slot = StyleSheet.flatten(screen.getByRole("button", { name: "다녀와" }).parent?.props.style) as { flexGrow?: number; flexBasis?: unknown; flex?: number };
    expect(slot.flex).toBeUndefined();
    expect(slot.flexGrow).toBe(1);
    expect(slot.flexBasis).toBe("auto");
  });

  test("buttonNote: 살아 있을 때 버튼 아래 한 줄, 지나면 없다. 꺼진 주 버튼은 이유까지 읽는다 (DR-89)", async () => {
    const primary = { label: "올려 줘", onPress: jest.fn(), disabled: true, accessibilityLabel: "올려 줘, 사진을 1장 넣으면 올릴 수 있어요" };
    await render(<ConfirmCard say="안내" primary={primary} secondary={{ label: "고칠래", onPress: jest.fn() }} buttonNote="사진을 1장 넣으면 올릴 수 있어요" />);
    expect(screen.getByTestId("confirm-card-button-note")).toHaveTextContent("사진을 1장 넣으면 올릴 수 있어요");
    const button = screen.getByRole("button", { name: "올려 줘, 사진을 1장 넣으면 올릴 수 있어요" });
    expect(button).toBeDisabled();
    await userEvent.press(button);
    expect(primary.onPress).not.toHaveBeenCalled();
    await render(<ConfirmCard say="안내" life="used" usedLabel="올려 줘" buttonNote="사진을 1장 넣으면 올릴 수 있어요" />);
    expect(screen.queryByTestId("confirm-card-button-note")).toBeNull();
  });

  test("textButton: 살아 있을 때 버튼 아래 글자 버튼, 누르면 콜백, 꺼지면 부르지 않고, 지나면 없다 (DR-70)", async () => {
    const onPress = jest.fn();
    const { rerender } = await render(<ConfirmCard say="안내" primary={{ label: "다녀와", onPress: jest.fn() }} secondary={{ label: "바꿀래", onPress: jest.fn() }} textButton={{ label: "옵션 바꾸기", onPress }} />);
    await userEvent.press(screen.getByRole("button", { name: "옵션 바꾸기" }));
    expect(screen.getByTestId("confirm-card-text-button")).toHaveStyle({ marginTop: -6 });
    expect(onPress).toHaveBeenCalledTimes(1);
    await rerender(<ConfirmCard say="안내" primary={{ label: "다녀와", onPress: jest.fn() }} textButton={{ label: "옵션 바꾸기", onPress, disabled: true }} />);
    await userEvent.press(screen.getByRole("button", { name: "옵션 바꾸기" }));
    expect(onPress).toHaveBeenCalledTimes(1);
    await rerender(<ConfirmCard say="안내" life="used" usedLabel="다녀와" textButton={{ label: "옵션 바꾸기", onPress }} />);
    expect(screen.queryByRole("button", { name: "옵션 바꾸기" })).toBeNull();
  });
});
