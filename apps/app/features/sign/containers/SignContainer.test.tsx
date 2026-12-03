import { createMockPouchi } from "@yongi/pouchi-native/mock";
import { act, screen, waitFor } from "@testing-library/react-native";
import type { ConfirmCard } from "@yongi/shared";
import { chatKey } from "../../chat/hooks/use-chat-state";
import { cardLife, chatReducer, emptyChatState } from "../../chat/store/chat-state";
import type { ChatState } from "../../chat/store/chat-state";
import { meReply } from "../../../testing/mock-api";
import { createTestApp, FAKE_CHAIN, renderWithApp } from "../../../testing/render";
import { emitRemove, mockRouter, pressAndroidBack, resetRouter } from "../../../testing/router";
import { resetSignRecord } from "../sign-record";
import { useSignStore } from "../sign-store";
import { SignContainer } from "./SignContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

const memory: Record<string, string> = {};
const storage = {
  getItemAsync: async (key: string) => memory[key] ?? null,
  setItemAsync: async (key: string, value: string) => void (memory[key] = value),
  deleteItemAsync: async (key: string) => void delete memory[key],
};

beforeEach(() => {
  resetRouter();
  for (const key of Object.keys(memory)) delete memory[key];
  resetSignRecord(storage);
  useSignStore.getState().clear();
});

const STEP = { sign: { mode: "request" as const, requestId: "req-1", title: "다녀와", expiresAtMs: Date.now() + 10 * 60 * 1000 }, summary: [{ label: "쓸 돈", value: "20,000원" }] };

async function setup() {
  const app = createTestApp({
    handlers: {
      "GET /api/me": { body: meReply({ species: "flower" }) },
      "POST /api/errands/e1/confirm/complete": { body: {} },
    },
  });
  const held = createMockPouchi({}, true);
  held.configure({ apiUrl: "x", tenantId: "t", returnUrl: "r", chainId: FAKE_CHAIN });
  app.services.pouchi = held;
  // 대화 카드를 눌러 서명으로 온 상태 (누른 글, busy)
  const card: ConfirmCard = { errandId: "e1", action: "pay", variant: "pay", say: "다녀올까용?", lines: [], notes: [], primary: { label: "다녀와", action: { do: "confirm" } }, consentToken: "t" };
  const seeded = [
    { type: "event" as const, eventId: "ev1", event: { type: "confirm_card" as const, card } },
    { type: "pressed" as const, key: "ev1", errandId: "e1", button: "primary", label: "다녀와", busy: true },
  ].reduce(chatReducer, emptyChatState);
  useSignStore.getState().begin({ step: STEP, complete: { kind: "errand", errandId: "e1" } });
  const view = await renderWithApp(<SignContainer />, app, { me: meReply({ species: "flower" }) });
  view.queryClient.setQueryData(chatKey, seeded);
  await waitFor(() => expect(held.calls.sign).toHaveLength(1));
  return { app, held, view };
}

const cancelled = (view: Awaited<ReturnType<typeof setup>>["view"]) => view.queryClient.getQueryData<ChatState>(chatKey)?.signCancelled ?? {};

const chatState = (view: Awaited<ReturnType<typeof setup>>["view"]): ChatState => view.queryClient.getQueryData<ChatState>(chatKey) ?? emptyChatState;
const life = (view: Awaited<ReturnType<typeof setup>>["view"]) => cardLife(chatState(view), "ev1");

describe("SignContainer 닫기 (Y-27: iOS 쓸어 닫기는 DR-52 대기)", () => {
  it("화면 지우기 동작(GO_BACK)과 안드로이드 뒤로는 같다: 창이 떠 있으면 취소 줄 없이 한 번 닫고 카드는 눌린 채 둔다", async () => {
    const { view } = await setup();
    expect(screen.getByText("20,000원")).toBeTruthy();
    let blocked = false;
    await act(async () => void (blocked = emitRemove("GO_BACK").blocked));
    expect(blocked).toBe(true);
    await act(async () => pressAndroidBack());
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(useSignStore.getState().current).toBeUndefined();
    expect(cancelled(view)).toEqual({});
    expect(life(view)).toMatchObject({ life: "used", pressedLabel: "다녀와", signCancelled: false });
    expect(chatState(view).busy).toBeUndefined();
  });

  it("뒤로 나간 뒤 승인이 늦게 닿으면 카드는 눌린 채, 취소 줄 없이, complete를 한 번 보낸다", async () => {
    const { app, held, view } = await setup();
    await act(async () => pressAndroidBack());
    await act(async () => held.settle());
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/confirm/complete")).toBe(1));
    expect(cancelled(view)).toEqual({});
    expect(life(view)).toMatchObject({ life: "used", pressedLabel: "다녀와", signCancelled: false });
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("뒤로 나간 뒤 창이 취소로 끝나면 그때 취소 줄을 쓰고 complete는 보내지 않는다", async () => {
    const { app, held, view } = await setup();
    held.queueSign("cancelled");
    await act(async () => pressAndroidBack());
    await act(async () => held.settle());
    await waitFor(() => expect(cancelled(view)).toEqual({ e1: true }));
    expect(app.mockApi.count("POST /api/errands/e1/confirm/complete")).toBe(0);
  });

  it("창이 닫힌 뒤(취소 결과)에 누른 뒤로는 서명 취소 줄을 쓴다", async () => {
    const { held, view } = await setup();
    held.queueSign("cancelled");
    await act(async () => held.settle());
    await waitFor(() => expect(cancelled(view)).toEqual({ e1: true }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("뒤로 두 번은 한 번만 처리한다", async () => {
    await setup();
    await act(async () => void emitRemove("GO_BACK"));
    await act(async () => void emitRemove("GO_BACK"));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });
});
