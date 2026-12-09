// design: DevAnswers1209.dc.html 2026-12-09c
import { act, screen, waitFor } from "@testing-library/react-native";
import { TextInput } from "react-native";
import type { ConfirmCard } from "@yongi/shared";
import { item, renderChatHarness } from "../../../testing/chat";
import { useChatNavStore } from "../store/chat-nav-store";
import { ChatThreadContainer } from "./ChatThreadContainer";
import { ComposerContainer } from "./ComposerContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

/** 테두리는 읽기에서 빠진 꾸밈이라 숨은 것도 찾는다 */
const HIDDEN = { includeHiddenElements: true };
const card: ConfirmCard = {
  errandId: "e1",
  action: "pay",
  variant: "pay",
  say: "42만 원에 사실래용?",
  lines: [{ label: "합계", value: "420,000원", tone: "strong", divider: true }],
  notes: [],
  primary: { label: "이걸로 살래", action: { do: "confirm" } },
  secondary: { label: "바꿀래", action: { do: "focus" } },
  consentToken: "tok1",
  expiresAtMs: 1,
};
const history = () => [item("e01", { type: "user", text: "아이패드 사 줘" }), item("e02", { type: "confirm_card", card })];

function Screen() {
  return (
    <>
      <ChatThreadContainer />
      <ComposerContainer />
    </>
  );
}

beforeEach(() => {
  useChatNavStore.setState({ focusComposer: false, confirmErrandId: undefined });
});

describe("DR-93: 용이끼리에서 대화 탭으로 오는 두 부탁", () => {
  it("입력칸에 초점 부탁: 입력칸에 초점이 가고 글은 비어 있고, 부탁은 한 번만 받는다", async () => {
    const focus = jest.spyOn(TextInput.prototype, "focus");
    await renderChatHarness(<Screen />, { history: history() });
    await waitFor(() => expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBeTruthy());
    focus.mockClear();
    await act(async () => useChatNavStore.getState().requestComposerFocus());
    await waitFor(() => expect(focus).toHaveBeenCalledTimes(1));
    expect(useChatNavStore.getState().focusComposer).toBe(false);
    expect(screen.getByPlaceholderText("꽃용이에게 시키기").props.value ?? "").toBe("");
    focus.mockRestore();
  });

  it("확인하러 가기: 살아 있는 확인 카드에 꽃색 테두리가 켜지고 1초 뒤 꺼진다", async () => {
    jest.useFakeTimers();
    try {
      await renderChatHarness(<Screen />, { history: history() });
      await waitFor(() => expect(screen.getByText(card.say)).toBeTruthy());
      expect(screen.queryByTestId("card-flash-frame", HIDDEN)).toBeNull();
      await act(async () => useChatNavStore.getState().requestConfirmJump("e1"));
      await act(async () => {
        jest.advanceTimersByTime(100);
      });
      expect(screen.getByTestId("card-flash-frame", HIDDEN)).toBeTruthy();
      expect(useChatNavStore.getState().confirmErrandId).toBeUndefined();
      await act(async () => {
        jest.advanceTimersByTime(1100);
      });
      expect(screen.queryByTestId("card-flash-frame", HIDDEN)).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("카드가 없거나 닫혔으면 테두리 없이 맨 아래로만 간다 (한계 뒤)", async () => {
    jest.useFakeTimers();
    try {
      await renderChatHarness(<Screen />, { history: history() });
      await waitFor(() => expect(screen.getByText(card.say)).toBeTruthy());
      await act(async () => useChatNavStore.getState().requestConfirmJump("other"));
      await act(async () => {
        jest.advanceTimersByTime(4000);
      });
      expect(screen.queryByTestId("card-flash-frame", HIDDEN)).toBeNull();
      expect(useChatNavStore.getState().confirmErrandId).toBeUndefined();
    } finally {
      jest.useRealTimers();
    }
  });
});

describe("DR-93 확인하러 가기: 결정이 난 뒤에만 부탁을 지운다", () => {
  it("기록에 그 카드가 아직 없으면 (옛 쪽) 기다리다 늦게 오면 그때 테두리를 켠다", async () => {
    jest.useFakeTimers();
    try {
      const harness = await renderChatHarness(<Screen />, { history: [item("e01", { type: "user", text: "안녕" }), item("e00", { type: "say", messageId: "m1", text: "네용" })] });
      await waitFor(() => expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBeTruthy());
      await act(async () => {
        jest.advanceTimersByTime(300);
      });
      await act(async () => useChatNavStore.getState().requestConfirmJump("e1"));
      await act(async () => {
        jest.advanceTimersByTime(600);
      });
      // 아직 카드가 없다: 부탁은 남아 있다 (맨 아래로 끝내 버리지 않는다)
      expect(useChatNavStore.getState().confirmErrandId).toBe("e1");
      expect(screen.queryByTestId("card-flash-frame", HIDDEN)).toBeNull();
      const pushed = harness.push({ type: "confirm_card", card }, "e02"); // push는 setTimeout(0)을 기다린다: 가짜 시계를 밀어 준다
      for (let i = 0; i < 5; i += 1) {
        await act(async () => {
          jest.advanceTimersByTime(20);
        });
      }
      await pushed;
      await act(async () => {
        jest.advanceTimersByTime(400);
      });
      expect(screen.getByTestId("card-flash-frame", HIDDEN)).toBeTruthy();
      expect(useChatNavStore.getState().confirmErrandId).toBeUndefined();
    } finally {
      jest.useRealTimers();
    }
  });

  it("끝내 카드가 없으면 한계(약 3초) 뒤 부탁을 지우고 맨 아래로", async () => {
    jest.useFakeTimers();
    try {
      await renderChatHarness(<Screen />, { history: [item("e01", { type: "user", text: "안녕" }), item("e00", { type: "say", messageId: "m1", text: "네용" })] });
      await waitFor(() => expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBeTruthy());
      await act(async () => {
        jest.advanceTimersByTime(300);
      });
      await act(async () => useChatNavStore.getState().requestConfirmJump("e1"));
      await act(async () => {
        jest.advanceTimersByTime(4000);
      });
      expect(useChatNavStore.getState().confirmErrandId).toBeUndefined();
      expect(screen.queryByTestId("card-flash-frame", HIDDEN)).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });
});
