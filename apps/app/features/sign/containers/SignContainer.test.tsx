import { createMockPouchi } from "@yongi/pouchi-native/mock";
import { act, screen, waitFor } from "@testing-library/react-native";
import { chatKey } from "../../chat/hooks/use-chat-state";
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
  useSignStore.getState().begin({ step: STEP, complete: { kind: "errand", errandId: "e1" } });
  const view = await renderWithApp(<SignContainer />, app, { me: meReply({ species: "flower" }) });
  await waitFor(() => expect(held.calls.sign).toHaveLength(1));
  return { app, held, view };
}

const cancelled = (view: Awaited<ReturnType<typeof setup>>["view"]) => view.queryClient.getQueryData<ChatState>(chatKey)?.signCancelled ?? {};

describe("SignContainer 닫기 (Y-27)", () => {
  it("화면 지우기 동작(GO_BACK)은 서명 취소다: 대화 카드에 취소 표시, 한 번 닫는다", async () => {
    const { view } = await setup();
    expect(screen.getByText("20,000원")).toBeTruthy();
    let blocked = false;
    await act(async () => void (blocked = emitRemove("GO_BACK").blocked));
    expect(blocked).toBe(true);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(cancelled(view)).toEqual({ e1: true });
    expect(useSignStore.getState().current).toBeUndefined();
  });

  it("안드로이드 뒤로는 같은 취소다", async () => {
    const { app, view } = await setup();
    await act(async () => pressAndroidBack());
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(cancelled(view)).toEqual({ e1: true });
    expect(app.mockApi.count("POST /api/errands/e1/confirm/complete")).toBe(0);
  });

  it("뒤로 나간 뒤 승인이 늦게 닿으면 버리지 않고 complete를 한 번 보내며, 취소 줄은 쓰지 않는다", async () => {
    const { app, held, view } = await setup();
    await act(async () => pressAndroidBack());
    expect(cancelled(view)).toEqual({ e1: true });
    await act(async () => held.settle());
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/confirm/complete")).toBe(1));
    expect(cancelled(view)).toEqual({});
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("뒤로 나간 뒤 창이 취소로 끝나면 complete를 보내지 않는다", async () => {
    const { app, held } = await setup();
    held.queueSign("cancelled");
    await act(async () => pressAndroidBack());
    await act(async () => held.settle());
    await act(async () => undefined);
    expect(app.mockApi.count("POST /api/errands/e1/confirm/complete")).toBe(0);
  });

  it("뒤로 두 번은 한 번만 처리한다", async () => {
    const { view } = await setup();
    await act(async () => void emitRemove("GO_BACK"));
    await act(async () => void emitRemove("GO_BACK"));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(cancelled(view)).toEqual({ e1: true });
  });
});
