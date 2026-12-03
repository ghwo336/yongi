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
      "POST /api/errands/e1/complete": { body: {} },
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
  it("iOS 쓸기(GO_BACK)는 서명 취소다: 대화 카드에 취소 표시, 한 번 닫는다", async () => {
    const { held, view } = await setup();
    expect(screen.getByText("20,000원")).toBeTruthy();
    let blocked = false;
    await act(async () => void (blocked = emitRemove("GO_BACK").blocked));
    expect(blocked).toBe(true);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(cancelled(view)).toEqual({ e1: true });
    expect(useSignStore.getState().current).toBeUndefined();
    // 늦게 온 창 결과로 서버에 complete를 보내지 않는다
    await act(async () => held.settle());
    await act(async () => undefined);
  });

  it("안드로이드 뒤로도 쓸기와 같은 결과다", async () => {
    const { app, view } = await setup();
    await act(async () => pressAndroidBack());
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(cancelled(view)).toEqual({ e1: true });
    expect(app.mockApi.count("POST /api/errands/e1/complete")).toBe(0);
  });

  it("쓸기 뒤 늦게 온 승인 결과로 complete를 보내지 않는다", async () => {
    const { app, held } = await setup();
    await act(async () => void emitRemove("GO_BACK"));
    await act(async () => held.settle());
    await act(async () => undefined);
    expect(app.mockApi.count("POST /api/errands/e1/complete")).toBe(0);
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("쓸기 두 번은 한 번만 처리한다", async () => {
    const { view } = await setup();
    await act(async () => void emitRemove("GO_BACK"));
    await act(async () => void emitRemove("GO_BACK"));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(cancelled(view)).toEqual({ e1: true });
  });
});
