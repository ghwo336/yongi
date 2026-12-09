import { fireEvent, render, screen, userEvent } from "@testing-library/react-native";
import { fontFamilyFor } from "../../Text";
import { color, motion, species } from "../../tokens";
import { Text, TextInput } from "react-native";
import { HIDDEN } from "../../testing";
import { Composer } from "./Composer";
import { CROSSFADE_MS } from "./Composer.styles";

const base = {
  placeholder: "꽃용이에게 시키기",
  micLabel: "말로 시키기",
  sendLabel: "보내기",
  onChange: () => undefined,
  onSubmit: () => undefined,
};

describe("Composer", () => {
  test("빈 칸은 검정 마이크 버튼만 있다", async () => {
    await render(<Composer {...base} value="" />);
    expect(screen.getByRole("button", { name: "말로 시키기" })).toHaveStyle({ backgroundColor: color.ink, width: 40 });
    expect(screen.queryByRole("button", { name: "보내기" })).toBeNull();
  });

  test("글이 있으면 마이크 자리가 꽃색 보내기 버튼 (36)", async () => {
    await render(<Composer {...base} value="내일 점심" />);
    expect(screen.getByRole("button", { name: "보내기" })).toHaveStyle({ backgroundColor: species.flower.accent, width: 36 });
    expect(screen.queryByRole("button", { name: "말로 시키기" })).toBeNull();
  });

  test("보내기 버튼과 키보드 return이 onSubmit을 부른다", async () => {
    const onSubmit = jest.fn();
    await render(<Composer {...base} value="내일 점심" onSubmit={onSubmit} />);
    await userEvent.press(screen.getByRole("button", { name: "보내기" }));
    await fireEvent(screen.getByTestId("composer-input"), "submitEditing");
    expect(onSubmit).toHaveBeenCalledTimes(2);
  });

  test("보내기 막힘이면 모양은 그대로 두고 부르지 않는다", async () => {
    const onSubmit = jest.fn();
    await render(<Composer {...base} value="내일 점심" onSubmit={onSubmit} submitBlocked />);
    expect(screen.getByRole("button", { name: "보내기" })).toBeTruthy();
    await userEvent.press(screen.getByRole("button", { name: "보내기" }));
    await fireEvent(screen.getByTestId("composer-input"), "submitEditing");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test("눌림 영역은 보이는 크기를 두고 44 이상으로 넓힌다 (마이크 40, 보내기 36)", async () => {
    const { rerender } = await render(<Composer {...base} value="" />);
    const mic = screen.getByRole("button", { name: "말로 시키기" });
    expect(mic.props.hitSlop).toBe(2);
    expect(40 + 2 * 2).toBeGreaterThanOrEqual(44);
    await rerender(<Composer {...base} value="점심" />);
    const send = screen.getByRole("button", { name: "보내기" });
    expect(send.props.hitSlop).toBe(4);
    expect(36 + 4 * 2).toBeGreaterThanOrEqual(44);
  });

  test("글을 쓰면 onChange", async () => {
    const onChange = jest.fn();
    await render(<Composer {...base} value="" onChange={onChange} />);
    await fireEvent.changeText(screen.getByTestId("composer-input"), "점심");
    expect(onChange).toHaveBeenCalledWith("점심");
  });

  test("공백만 있으면 마이크 모양", async () => {
    await render(<Composer {...base} value="   " />);
    expect(screen.getByRole("button", { name: "말로 시키기" })).toBeTruthy();
  });

  test.each(["", "   "])("글이 비어 있으면(%j) 키보드 return이 보내지 않는다", async (value) => {
    const onSubmit = jest.fn();
    await render(<Composer {...base} value={value} onSubmit={onSubmit} />);
    await fireEvent(screen.getByTestId("composer-input"), "submitEditing");
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test("마이크와 보내기는 같은 자리에서 크로스페이드하고, 안 보이는 쪽은 읽히지 않는다", async () => {
    await render(<Composer {...base} value="" />);
    const mic = screen.getByRole("button", { name: "말로 시키기" });
    expect(mic).toBeTruthy();
    expect(screen.queryByRole("button", { name: "보내기" })).toBeNull();
    expect(CROSSFADE_MS).toBe(100);
  });

  describe("사진 버튼과 미리 보기 (DR-86)", () => {
    const attach = { label: "사진 보내기", onPress: jest.fn() };

    beforeEach(() => jest.clearAllMocks());

    test("attach가 없으면 사진 버튼이 없다 (+ 버튼도 없다)", async () => {
      await render(<Composer {...base} value="" />);
      expect(screen.queryByTestId("composer-attach")).toBeNull();
      expect(screen.queryByRole("button", { name: "사진 보내기" })).toBeNull();
    });

    test("사진 버튼: 왼쪽 40 원 (바탕 없음), image 22 muted, 왼쪽 여백 4, 사이 2", async () => {
      await render(<Composer {...base} value="" attach={attach} />);
      const button = screen.getByRole("button", { name: "사진 보내기" });
      expect(button).toHaveStyle({ width: 40, height: 40, borderRadius: 20 });
      expect(button).not.toHaveStyle({ backgroundColor: color.ink });
      const icon = screen.getByTestId("icon-image", HIDDEN);
      expect(icon.props.width).toBe(22);
      expect(icon.props.stroke).toBe(color.muted);
      expect(screen.getByTestId("composer-row")).toHaveStyle({ paddingLeft: 4, gap: 2 });
      expect(button.props.hitSlop).toBe(2);
    });

    test("사진 버튼을 누르면 onPress", async () => {
      await render(<Composer {...base} value="" attach={attach} />);
      await userEvent.press(screen.getByRole("button", { name: "사진 보내기" }));
      expect(attach.onPress).toHaveBeenCalledTimes(1);
    });

    test("비활성 (4장 꽉 참, 끊김): 아이콘 chevron, 눌러도 부르지 않는다", async () => {
      await render(<Composer {...base} value="" attach={{ ...attach, disabled: true }} />);
      expect(screen.getByTestId("icon-image", HIDDEN).props.stroke).toBe(color.chevron);
      expect(screen.getByRole("button", { name: "사진 보내기" })).toBeDisabled();
      await userEvent.press(screen.getByRole("button", { name: "사진 보내기" }));
      expect(attach.onPress).not.toHaveBeenCalled();
    });

    test("키보드가 열려도 같은 자리 (글이 있어도 왼쪽 여백 4)", async () => {
      await render(<Composer {...base} value="점심" attach={attach} />);
      expect(screen.getByTestId("composer-row")).toHaveStyle({ paddingLeft: 4 });
      expect(screen.getByRole("button", { name: "사진 보내기" })).toBeTruthy();
    });

    test("top이 있으면 위에 그리고 모서리 24 (없으면 26)", async () => {
      const { rerender } = await render(<Composer {...base} value="" attach={attach} top={<Text>칸 줄</Text>} />);
      expect(screen.getByText("칸 줄")).toBeTruthy();
      expect(screen.getByTestId("composer")).toHaveStyle({ borderRadius: 24 });
      await rerender(<Composer {...base} value="" attach={attach} />);
      expect(screen.getByTestId("composer")).toHaveStyle({ borderRadius: 26 });
    });

    test("글이 없어도 사진이 있으면 꽃색 보내기 버튼, 누르면 onSubmit", async () => {
      const onSubmit = jest.fn();
      await render(<Composer {...base} value="" attach={attach} hasAttachments onSubmit={onSubmit} />);
      expect(screen.getByRole("button", { name: "보내기" })).toHaveStyle({ backgroundColor: species.flower.accent });
      expect(screen.queryByRole("button", { name: "말로 시키기" })).toBeNull();
      await userEvent.press(screen.getByRole("button", { name: "보내기" }));
      await fireEvent(screen.getByTestId("composer-input"), "submitEditing");
      expect(onSubmit).toHaveBeenCalledTimes(2);
    });

    test("보내기 비활성 (올리는 중, 실패): surface 바탕 + chevron 화살표, 부르지 않는다", async () => {
      const onSubmit = jest.fn();
      await render(<Composer {...base} value="이거" attach={attach} hasAttachments sendDisabled onSubmit={onSubmit} />);
      const send = screen.getByRole("button", { name: "보내기" });
      expect(send).toHaveStyle({ backgroundColor: color.surface, width: 36 });
      expect(screen.getByTestId("icon-send", HIDDEN).props.stroke).toBe(color.chevron);
      await userEvent.press(send);
      await fireEvent(screen.getByTestId("composer-input"), "submitEditing");
      expect(onSubmit).not.toHaveBeenCalled();
    });
  });

  describe("초점 신호 (DR-93)", () => {
    /** jest 목 TextInput의 focus (실제 초점이 아니라 불린 횟수로 본다) */
    const focus = TextInput.prototype.focus as unknown as jest.Mock;
    beforeEach(() => focus.mockClear());

    test("신호가 올라가면 입력칸에 초점 (글은 넣지 않는다). 마운트 전에 이미 올라간 신호도 놓치지 않는다", async () => {
      const view = await render(<Composer {...base} value="" focusSignal={1} />);
      expect(focus).toHaveBeenCalledTimes(1);
      await view.rerender(<Composer {...base} value="" focusSignal={2} />);
      expect(focus).toHaveBeenCalledTimes(2);
      expect(screen.getByTestId("composer-input").props.value).toBe("");
    });

    test("신호가 없거나 0이면 초점을 주지 않는다", async () => {
      await render(<Composer {...base} value="" focusSignal={0} />);
      await render(<Composer {...base} value="" />);
      expect(focus).not.toHaveBeenCalled();
    });

    test("같은 값으로 다시 그려도 다시 초점을 주지 않는다", async () => {
      const view = await render(<Composer {...base} value="" focusSignal={1} />);
      await view.rerender(<Composer {...base} value="" focusSignal={2} />);
      await view.rerender(<Composer {...base} value="a" focusSignal={2} />);
      expect(focus).toHaveBeenCalledTimes(2);
    });
  });

  describe("멈추기 (DR-90)", () => {
    const stop = { label: "멈추기", onPress: jest.fn() };

    test("입력이 비어 있으면 마이크 자리에 ink 원 40 + 흰 네모 12 (모서리 3), 읽기는 멈추기, 마이크는 빠진다", async () => {
      await render(<Composer {...base} value="" stop={stop} />);
      const button = screen.getByRole("button", { name: "멈추기" });
      expect(button).toHaveStyle({ width: 40, height: 40, borderRadius: 20, backgroundColor: color.ink });
      expect(button.props.hitSlop).toBe(2);
      expect(screen.queryByRole("button", { name: "말로 시키기" })).toBeNull();
    });

    test("누르면 onPress", async () => {
      const onPress = jest.fn();
      await render(<Composer {...base} value="" stop={{ label: "멈추기", onPress }} />);
      await userEvent.press(screen.getByRole("button", { name: "멈추기" }));
      expect(onPress).toHaveBeenCalledTimes(1);
    });

    test("글을 쓰기 시작하면 보내기 버튼이 되고 멈추기는 빠진다", async () => {
      await render(<Composer {...base} value="앗 잠깐" stop={stop} />);
      expect(screen.getByRole("button", { name: "보내기" })).toBeTruthy();
      expect(screen.queryByRole("button", { name: "멈추기" })).toBeNull();
    });

    test("stop이 없으면 늘 하던 마이크다", async () => {
      await render(<Composer {...base} value="" />);
      expect(screen.getByRole("button", { name: "말로 시키기" })).toBeTruthy();
      expect(screen.queryByTestId("composer-stop")).toBeNull();
    });
  });

  describe("누름 모양 (DR-92)", () => {
    const grant = { nativeEvent: { touches: [], pageX: 0, pageY: 0, locationX: 0, locationY: 0, timestamp: 0 }, persist: () => undefined };
    const scaled = { transform: [{ scale: motion.press.scale }] };

    test("바탕 없는 사진 버튼은 투명도 0.6, 크기는 그대로", async () => {
      await render(<Composer {...base} value="" attach={{ label: "사진 보내기", onPress: () => undefined }} />);
      await fireEvent(screen.getByTestId("composer-attach"), "responderGrant", grant);
      expect(screen.getByTestId("composer-attach")).toHaveStyle({ opacity: 0.6 });
      expect(screen.getByTestId("composer-attach")).not.toHaveStyle(scaled);
    });

    test("비활성 사진 버튼은 눌러도 반응이 없다", async () => {
      await render(<Composer {...base} value="" attach={{ label: "사진 보내기", onPress: () => undefined, disabled: true }} />);
      await fireEvent(screen.getByTestId("composer-attach"), "responderGrant", grant);
      expect(screen.getByTestId("composer-attach")).not.toHaveStyle({ opacity: 0.6 });
    });

    test("채운 원(마이크, 보내기, 멈추기)은 크기 0.97", async () => {
      const stop = { label: "멈추기", onPress: () => undefined };
      await render(<Composer {...base} value="" stop={stop} />);
      await fireEvent(screen.getByRole("button", { name: "멈추기" }), "pressIn");
      expect(screen.getByRole("button", { name: "멈추기" })).toHaveStyle(scaled);
      expect(screen.getByRole("button", { name: "멈추기" })).not.toHaveStyle({ opacity: 0.6 });
    });

    test("마이크와 보내기도 0.97", async () => {
      const { rerender } = await render(<Composer {...base} value="" />);
      await fireEvent(screen.getByRole("button", { name: "말로 시키기" }), "pressIn");
      expect(screen.getByRole("button", { name: "말로 시키기" })).toHaveStyle(scaled);
      await rerender(<Composer {...base} value="점심" />);
      await fireEvent(screen.getByRole("button", { name: "보내기" }), "pressIn");
      expect(screen.getByRole("button", { name: "보내기" })).toHaveStyle(scaled);
    });
  });

  describe("상대 물음에 답하는 중 띠 (DR-102)", () => {
    const replyTo = { label: "별용이에게 답하는 중", emphasis: "별용이", cancelLabel: "답하기 취소", onCancel: jest.fn() };

    beforeEach(() => jest.clearAllMocks());

    test("replyTo가 없으면 띠가 없다", async () => {
      await render(<Composer {...base} value="" />);
      expect(screen.queryByTestId("composer-reply-band")).toBeNull();
    });

    test("입력칸 맨 위 회색(surface) 34, reply 아이콘 14 muted, 글 12 muted (이름만 굵게 ink), 안쪽 0 8 0 16, 사이 6", async () => {
      await render(<Composer {...base} value="" replyTo={replyTo} />);
      const band = screen.getByTestId("composer-reply-band");
      expect(band).toHaveStyle({ height: 34, backgroundColor: color.surface, paddingLeft: 16, paddingRight: 8, gap: 6 });
      expect(screen.getByTestId("icon-reply", HIDDEN).props.width).toBe(14);
      expect(screen.getByTestId("icon-reply", HIDDEN).props.stroke).toBe(color.muted);
      expect(screen.getByText("별용이")).toHaveStyle({ fontFamily: fontFamilyFor("700"), color: color.ink });
      expect(screen.getByLabelText("별용이에게 답하는 중")).toBeTruthy();
      // 띠가 입력 줄보다 먼저다
      const shell = screen.getByTestId("composer");
      expect(shell.children[0]).toBe(band);
    });

    test("띠가 있으면 입력 줄 높이 52, 위 두 모서리는 바깥 모서리 26에서 테두리 1을 뺀 25", async () => {
      await render(<Composer {...base} value="" replyTo={replyTo} />);
      expect(screen.getByTestId("composer-row")).toHaveStyle({ height: 52 });
      expect(screen.getByTestId("composer-reply-band")).toHaveStyle({ borderTopLeftRadius: 25, borderTopRightRadius: 25 });
    });

    test("x는 취소만 부르고 눌림 영역이 44 이상이다", async () => {
      await render(<Composer {...base} value="쓰던 글" replyTo={replyTo} />);
      const cancel = screen.getByRole("button", { name: "답하기 취소" });
      expect(cancel.props.hitSlop).toEqual({ top: 5, bottom: 5, left: 10, right: 10 });
      await userEvent.press(cancel);
      expect(replyTo.onCancel).toHaveBeenCalledTimes(1);
      expect(screen.getByDisplayValue("쓰던 글")).toBeTruthy();
    });

    test("강조할 이름이 없으면 글 전체가 그대로", async () => {
      await render(<Composer {...base} value="" replyTo={{ ...replyTo, emphasis: undefined }} />);
      expect(screen.getByText("별용이에게 답하는 중")).toBeTruthy();
    });
  });
});
