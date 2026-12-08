import { Keyboard } from "react-native";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { PouchiError } from "@yongi/pouchi-native";
import type { ConfirmCard, StoredChatEvent } from "@yongi/shared";
import type { MockHandler } from "../../../testing/mock-api";
import { renderChatHarness, item } from "../../../testing/chat";
import { emitRemove, mockRouter, pressAndroidBack, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { SignContainer } from "../../sign/containers/SignContainer";
import { SIGN_RECORD_KEY, loadSignRecord, resetSignRecord, wasWindowOpened } from "../../sign/sign-record";
import type { SecureStorage } from "../../../lib/session";
import { useSignStore } from "../../sign/sign-store";
import { memoryStorage } from "../../../testing/render";
import { useResultHaptics } from "../hooks/use-result-haptics";
import { ChatThreadContainer } from "./ChatThreadContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

const SOON = () => Date.now() + 10 * 60 * 1000;

const payCard: ConfirmCard = {
  errandId: "e1",
  action: "pay",
  variant: "pay",
  say: "늘 먹던 거 9,500원이에용. 이대로 다녀올까용?",
  lines: [
    { label: "김밥 2줄", value: "7,000원" },
    { label: "어묵", value: "2,500원" },
    { label: "합계", value: "9,500원", tone: "strong", divider: true },
  ],
  notes: [{ icon: "shield", text: "주문 서비스 권한 안이에요", chain: true }],
  primary: { label: "다녀와", action: { do: "confirm" } },
  secondary: { label: "바꿀래", action: { do: "focus" } },
  consentToken: "tok1",
  expiresAtMs: 1,
};
const signStep = (id: string, rows: { label: string; value: string }[] = [{ label: "받는 곳", value: "주문 서비스" }]) => ({
  next: "sign" as const,
  step: { sign: { mode: "request" as const, requestId: id, title: "점심", expiresAtMs: SOON() }, summary: rows },
});
const errandView = { id: "e1", kind: "order", status: "running", icon: "order", title: "점심", sub: "주문 서비스", statusTag: { label: "하는 중", tone: "accent" }, struck: false, dayLabel: "오늘" };

const blockedCard = (patch: Partial<ConfirmCard>): ConfirmCard => ({
  errandId: "e1",
  action: "none",
  variant: "blocked",
  say: "못 갔어용.",
  lines: [],
  notes: [],
  ...patch,
});
const blocked = (code: Extract<StoredChatEvent, { type: "blocked" }>["code"], card: ConfirmCard, serviceId?: string): StoredChatEvent => ({
  type: "blocked",
  errandId: "e1",
  code,
  card,
  ...(serviceId ? { serviceId } : {}),
});

/** 실제 앱처럼 서명 정보가 있을 때만 서명 화면이 열려 있다 (닫히면 사라진다) */
function SignHost() {
  const current = useSignStore((store) => store.current);
  return current ? <SignContainer /> : null;
}

function Screen() {
  useResultHaptics();
  return (
    <>
      <ChatThreadContainer />
      <SignHost />
    </>
  );
}

beforeEach(() => {
  resetRouter();
  resetSignRecord(memoryStorage());
  useSignStore.setState({ current: undefined });
  useOnlineStore.setState({ online: true });
});

const history = (card: ConfirmCard) => [item("e01", { type: "user", text: "점심 늘 먹던 걸로 시켜 줘" }), item("e02", { type: "confirm_card", card })];

describe("확인 카드 (Confirm, Main, OrderLive, OrderDone)", () => {
  it("줄, 방패 메모, 버튼 둘이 서버 글 그대로 그려진다", async () => {
    await renderChatHarness(<Screen />, { history: history(payCard) });
    await waitFor(() => expect(screen.getByText(payCard.say)).toBeTruthy());
    for (const text of ["김밥 2줄", "7,000원", "어묵", "합계", "9,500원", "주문 서비스 권한 안이에요"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole("button", { name: "다녀와" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "바꿀래" })).toBeTruthy();
  });

  it("새로 읽은 기록이 비어 있으면 그 심부름은 서명 창을 연 적 없음", async () => {
    resetSignRecord(memoryStorage());
    await loadSignRecord();
    expect(wasWindowOpened("e1")).toBe(false);
  });

  it("다녀와 → 확인 → 서명 창 → complete → 카드는 씀, 진행 카드와 다녀옴 말풍선과 영수증 링크 (자동 재시도 없음)", async () => {
    const { app, push } = await renderChatHarness(<Screen />, {
      history: history(payCard),
      handlers: {
        "POST /api/errands/e1/confirm": { body: signStep("req-1") },
        "POST /api/errands/e1/confirm/complete": { body: { errand: errandView } },
      },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "다녀와" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/sign"));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/confirm/complete")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/errands/e1/confirm")?.body).toEqual({ consentToken: "tok1" });
    expect(app.pouchi.calls.sign).toEqual([{ requestId: "req-1", title: "점심" }]);
    // 서명 창을 연 심부름 기록 (끊김 멈춤 카드의 근거)
    expect(wasWindowOpened("e1")).toBe(true);
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/errands/e1/confirm/complete")?.body).toEqual({ result: { resultHandle: "mock-result:req-1" } });
    expect(app.haptics.impactLight).toHaveBeenCalledTimes(1);
    // 서명이 끝나면 sign 화면은 스스로 닫히고 카드는 씀(누른 글)
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole("button", { name: "바꿀래" })).toBeNull());
    expect(screen.getByLabelText("다녀와")).toBeTruthy();

    // 서버가 판정한 뒤에만 진행 카드가 끝나고 다녀옴 말풍선이 온다
    expect(screen.queryByText("도착했어용!")).toBeNull();
    await push({ type: "live_card", live: { errandId: "e1", state: "waiting", icon: "order", title: "점심 들고 오는 중", sub: "주문 서비스, 9,500원", startedAtMs: Date.now(), checks: [{ state: "pass", text: "가게가 받음" }, { state: "wait", text: "만드는 중" }, { state: "todo", text: "도착" }] } });
    expect(screen.getByText("점심 들고 오는 중")).toBeTruthy();
    expect(screen.getByLabelText("확인됨, 가게가 받음")).toBeTruthy();
    expect(screen.getByLabelText("기다리는 중, 만드는 중")).toBeTruthy();
    expect(screen.getByLabelText("아직, 도착")).toBeTruthy();
    await push({ type: "live_card", live: { errandId: "e1", state: "done", icon: "order", title: "점심 도착", sub: "주문 서비스, 9,500원", doneText: "다녀옴" } });
    expect(screen.queryByText("점심 들고 오는 중")).toBeNull();
    expect(screen.getAllByText("점심 도착")).toHaveLength(1);
    expect(app.haptics.success).not.toHaveBeenCalled();
    await push({ type: "result", errandId: "e1", text: "도착했어용! 김밥 2줄, 어묵 받았어용.", receipt: true });
    expect(app.haptics.success).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole("button", { name: "마루 체인 영수증" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/errands/[id]/receipt", params: { id: "e1" } });
    // 진행 카드 누름은 상세로
    await fireEvent.press(screen.getByLabelText(/점심 도착/));
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/errands/[id]", params: { id: "e1" } });
  });

  it("영수증이 없으면(receipt 거짓) 링크를 그리지 않는다", async () => {
    const { push } = await renderChatHarness(<Screen />);
    await push({ type: "result", errandId: "e1", text: "못 갔어용", receipt: false });
    await waitFor(() => expect(screen.getByText("못 갔어용")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "마루 체인 영수증" })).toBeNull();
  });

  it("두 번 눌러도 confirm은 한 번, 진행 중에는 두 버튼 다 못 누른다", async () => {
    let release: () => void = () => undefined;
    const { app } = await renderChatHarness(<Screen />, {
      history: history(payCard),
      handlers: { "POST /api/errands/e1/confirm": () => new Promise((resolve) => (release = () => resolve({ body: signStep("r") }))) },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "다녀와" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
    await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
    expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(1);
    await waitFor(() => expect(screen.getByRole("button", { name: "바꿀래" })).toBeDisabled());
    await act(async () => release());
  });

  it("서명 창을 취소하면 카드는 살아 있고 버튼 아래 한 줄, 다시 누르면 줄이 사라진다 (진동 없음)", async () => {
    const { app } = await renderChatHarness(<Screen />, {
      history: history(payCard),
      handlers: { "POST /api/errands/e1/confirm": { body: signStep("req-1") } },
    });
    app.pouchi.queueSign("cancelled");
    await waitFor(() => expect(screen.getByRole("button", { name: "다녀와" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
    await waitFor(() => expect(screen.getByText("파우치에서 취소했어요. 다시 누르면 이어서 해요")).toBeTruthy());
    expect(app.mockApi.count("POST /api/errands/e1/confirm/complete")).toBe(0);
    expect(screen.getByRole("button", { name: "다녀와" })).not.toBeDisabled();
    expect(mockRouter.back).toHaveBeenCalled();
    expect(app.haptics.warning).not.toHaveBeenCalled();
    // 다시 누르면 같은 확인 토큰으로 이어서
    app.pouchi.queueSign("cancelled");
    await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(2));
    await waitFor(() => expect(screen.getByText("파우치에서 취소했어요. 다시 누르면 이어서 해요")).toBeTruthy());
  });

  it("서명 거절(rejected)도 같은 취소 줄", async () => {
    const { app } = await renderChatHarness(<Screen />, {
      history: history(payCard),
      handlers: { "POST /api/errands/e1/confirm": { body: signStep("req-1") } },
    });
    app.pouchi.queueSign("rejected");
    await waitFor(() => expect(screen.getByRole("button", { name: "다녀와" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
    await waitFor(() => expect(screen.getByText("파우치에서 취소했어요. 다시 누르면 이어서 해요")).toBeTruthy());
  });

  it("파우치가 바쁘면 글 없이 닫고 취소 줄도 붙이지 않는다", async () => {
    const { app } = await renderChatHarness(<Screen />, {
      history: history(payCard),
      handlers: { "POST /api/errands/e1/confirm": { body: signStep("req-1") } },
    });
    app.pouchi.openSignRequest = jest.fn(async () => {
      throw new PouchiError("BUSY", "busy");
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "다녀와" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(screen.queryByText("파우치에서 취소했어요. 다시 누르면 이어서 해요")).toBeNull();
    expect(app.mockApi.count("POST /api/errands/e1/confirm/complete")).toBe(0);
  });

  it("결과 모름(unknown)이어도 complete를 부른다 (서버가 찾는다)", async () => {
    const { app } = await renderChatHarness(<Screen />, {
      history: history(payCard),
      handlers: {
        "POST /api/errands/e1/confirm": { body: signStep("req-1") },
        "POST /api/errands/e1/confirm/complete": { body: { errand: errandView } },
      },
    });
    app.pouchi.queueSign("unknown");
    await waitFor(() => expect(screen.getByRole("button", { name: "다녀와" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/confirm/complete")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/errands/e1/confirm/complete")?.body).toEqual({ result: {} });
  });

  describe("서명 창을 연 기록과 창 열기 (SignContainer)", () => {
    const failingWrite = (): SecureStorage & { data: Record<string, string> } => {
      const base = memoryStorage();
      return { ...base, data: {}, setItemAsync: async () => Promise.reject(new Error("full")) };
    };
    async function openSign() {
      const view = await renderChatHarness(<Screen />, { history: history(payCard), handlers: { "POST /api/errands/e1/confirm": { body: signStep("req-1") } } });
      await waitFor(() => expect(screen.getByRole("button", { name: "다녀와" })).toBeTruthy());
      mockRouter.back.mockClear();
      return view;
    }

    it("기록 저장이 실패하면 파우치 창을 열지 않고 글 없이 닫는다 (다시 켜도 거짓 안내가 없다)", async () => {
      const storage = failingWrite();
      resetSignRecord(storage);
      const { app } = await openSign();
      await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
      await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
      expect(app.pouchi.calls.sign).toEqual([]); // 창이 열린 적 없다
      expect(app.mockApi.count("POST /api/errands/e1/confirm/complete")).toBe(0);
      // 앱을 다시 켠다: 기록에는 없지만 창이 열린 적도 없으므로 "연 적 없음"이 맞다
      resetSignRecord(storage);
      await loadSignRecord();
      expect(wasWindowOpened("e1")).toBe(false);
      expect(app.pouchi.calls.sign).toEqual([]);
      // 카드는 살아 있다 (같은 키로 다시 누를 수 있다)
      expect(screen.getByRole("button", { name: "다녀와" })).not.toBeDisabled();
    });

    it("기록을 남기는 동안 뒤로를 누르면 기록이 끝나도 창을 열지 않는다", async () => {
      let release: () => void = () => undefined;
      let writing = false;
      const base = memoryStorage();
      resetSignRecord({
        ...base,
        setItemAsync: (key, value) =>
          new Promise<void>((resolve) => {
            writing = true;
            release = () => void base.setItemAsync(key, value).then(resolve);
          }),
      });
      const { app } = await openSign();
      await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
      await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/sign"));
      await waitFor(() => expect(writing).toBe(true));
      await act(async () => void emitRemove("GO_BACK")); // 서명 취소로 닫힘
      await act(async () => release());
      await act(async () => undefined);
      expect(app.pouchi.calls.sign).toEqual([]);
      expect(mockRouter.back).toHaveBeenCalledTimes(1);
    });

    it("기록은 파우치 창을 열기 전에 남는다 (순서)", async () => {
      const base = memoryStorage();
      const order: string[] = [];
      resetSignRecord({ ...base, setItemAsync: async (key, value) => { order.push("saved"); await base.setItemAsync(key, value); } });
      const { app } = await openSign();
      const original = app.pouchi.openSignRequest.bind(app.pouchi);
      app.pouchi.openSignRequest = jest.fn(async (input) => {
        order.push("open");
        return original(input);
      });
      await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
      await waitFor(() => expect(order).toContain("open"));
      expect(order).toEqual(["saved", "open"]);
      expect(JSON.parse((await base.getItemAsync(SIGN_RECORD_KEY)) ?? "[]")).toEqual(["e1"]);
    });
  });

  describe("서명 화면이 닫히는 길 (스스로, 쓸기, 안드로이드 뒤로, 끝난 뒤)", () => {
    const CANCEL_LINE = "파우치에서 취소했어요. 다시 누르면 이어서 해요";
    async function openSign(handlers: Record<string, MockHandler> = {}) {
      const view = await renderChatHarness(<Screen />, {
        history: history(payCard),
        handlers: { "POST /api/errands/e1/confirm": { body: signStep("req-1") }, ...handlers },
      });
      await waitFor(() => expect(screen.getByRole("button", { name: "다녀와" })).toBeTruthy());
      mockRouter.back.mockClear(); // 이 틀은 서명 정보가 없을 때 서명 화면을 한 번 닫는다 (실제 앱은 서명이 있을 때만 연다)
      return view;
    }

    it("서명이 끝나면 스스로 한 번만 닫는다 (뒤로가 다시 막지 않는다)", async () => {
      const { app } = await openSign({ "POST /api/errands/e1/confirm/complete": { body: { errand: errandView } } });
      app.pouchi.queueSign("approved");
      await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
      await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/confirm/complete")).toBe(1));
      await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
      expect(useSignStore.getState().current).toBeUndefined();
    });

    it("취소로 닫을 때도 한 번만 닫는다", async () => {
      const { app } = await openSign();
      app.pouchi.queueSign("cancelled");
      await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
      await waitFor(() => expect(screen.getByText(CANCEL_LINE)).toBeTruthy());
      expect(mockRouter.back).toHaveBeenCalledTimes(1);
    });

    it("창이 떠 있을 때 쓸기: 취소 줄 없이 한 번만 닫고 카드는 눌린 채 둔다 (결과를 모른다)", async () => {
      const { app } = await openSign();
      app.pouchi.openSignRequest = jest.fn(() => new Promise(() => undefined));
      await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
      await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/sign"));
      await act(async () => void emitRemove("GO_BACK"));
      await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
      expect(screen.queryByText(CANCEL_LINE)).toBeNull();
    });

    it("창이 떠 있을 때 안드로이드 뒤로: 취소 줄 없이 한 번만 닫고 카드는 눌린 채 둔다 (결과를 모른다)", async () => {
      const { app } = await openSign();
      app.pouchi.openSignRequest = jest.fn(() => new Promise(() => undefined));
      await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
      await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/sign"));
      await act(async () => pressAndroidBack());
      await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
      expect(screen.queryByText(CANCEL_LINE)).toBeNull();
    });

    it("응답을 못 받아 쥔 결과는 이어지면 같은 키로 다시 묻고, 닫는다 (끊김 뒤 이어짐)", async () => {
      let attempts = 0;
      const { app } = await openSign({
        "POST /api/errands/e1/confirm/complete": () => {
          attempts += 1;
          if (attempts <= 2) throw new TypeError("network lost"); // 응답을 두 번 못 받는다
          return { body: { errand: errandView } };
        },
      });
      app.pouchi.queueSign("approved");
      await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
      await waitFor(() => expect(attempts).toBe(2));
      expect(mockRouter.back).not.toHaveBeenCalled();
      await act(async () => useOnlineStore.setState({ online: false }));
      expect(screen.getByRole("button", { name: "파우치 다시 열기" })).toBeDisabled();
      await act(async () => useOnlineStore.setState({ online: true }));
      await waitFor(() => expect(attempts).toBe(3));
      await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
      expect(app.pouchi.calls.sign).toHaveLength(1); // 창을 새로 열지 않는다
    });

    it("승인 결과를 쥔 채 뒤로(응답을 못 받음): 취소 줄이 아니다. 닫고 같은 키로 한 번 더 물으며 카드는 서버 판정을 기다린다 (C2)", async () => {
      let attempts = 0;
      const { app } = await openSign({
        "POST /api/errands/e1/confirm/complete": () => {
          attempts += 1;
          if (attempts <= 2) throw new TypeError("network lost"); // 응답을 두 번 못 받는다
          return { body: { errand: errandView } };
        },
      });
      app.pouchi.queueSign("approved");
      await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
      await waitFor(() => expect(attempts).toBe(2));
      // 요청이 닿은 것과 실패가 처리된 것은 다르다: 결과를 쥐고 busy가 풀릴 때까지 기다린 뒤에 나간다 (보내는 중에는 뒤로가 막힌다)
      await waitFor(() => expect(screen.getByRole("button", { name: "파우치 다시 열기" })).not.toBeDisabled());
      await act(async () => void emitRemove("GO_BACK"));
      await waitFor(() => expect(attempts).toBe(3));
      await waitFor(() => expect(screen.queryByRole("button", { name: "다녀와" })).toBeNull()); // 다시 눌러 새로 시작하지 못한다
      expect(screen.queryByText(CANCEL_LINE)).toBeNull();
      expect(mockRouter.back).toHaveBeenCalledTimes(1);
      expect(useSignStore.getState().current).toBeUndefined();
    });

    it("서버가 오류로 답해 쥔 결과로 뒤로: 취소 줄이 아니고 다시 보내지 않는다", async () => {
      const { app } = await openSign({ "POST /api/errands/e1/confirm/complete": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } });
      app.pouchi.queueSign("approved");
      await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
      await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/confirm/complete")).toBe(1));
      await waitFor(() => expect(screen.getByRole("button", { name: "파우치 다시 열기" })).not.toBeDisabled());
      await act(async () => void emitRemove("GO_BACK"));
      await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
      expect(app.mockApi.count("POST /api/errands/e1/confirm/complete")).toBe(1);
      expect(screen.queryByText(CANCEL_LINE)).toBeNull();
    });
  });

  it("서명이 둘인 일(한도 올리고 결제): 같은 화면에서 요약만 바꿔 다음 창을 연다", async () => {
    const limitCard: ConfirmCard = {
      ...payCard,
      action: "limit",
      variant: "limit",
      say: "예쁜 거 찾았어용. 그런데 62,000원이라 한 번에 쓸 돈 5만 원을 넘어용.",
      offer: { icon: "flower", title: "작약 꽃다발", sub: "내일 오전 도착", price: "62,000원" },
      lines: [{ label: "지금 한 번에 쓸 돈", value: "50,000원" }, { label: "올릴 한도", value: "62,000원", tone: "accent" }],
      primary: { label: "올리고 다녀와", action: { do: "confirm" } },
      secondary: { label: "다른 거 찾아 줘", action: { do: "send", text: "다른 거 찾아 줘" } },
    };
    const { app } = await renderChatHarness(<Screen />, {
      history: history(limitCard),
      handlers: {
        "POST /api/errands/e1/confirm": { body: signStep("lim-1", [{ label: "한 번에", value: "62,000원까지" }]) },
        "POST /api/errands/e1/confirm/complete": ({ body }) => ({ body: (body as { result: { resultHandle?: string } }).result.resultHandle === "mock-result:lim-1" ? signStep("pay-2", [{ label: "금액", value: "62,000원" }]) : { errand: errandView } }),
      },
    });
    await waitFor(() => expect(screen.getByText("작약 꽃다발")).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "올리고 다녀와" }));
    await waitFor(() => expect(app.pouchi.calls.sign.map((s) => s.requestId)).toEqual(["lim-1", "pay-2"]));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/confirm/complete")).toBe(2));
    await waitFor(() => expect(useSignStore.getState().current).toBeUndefined());
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("만료된 카드를 누르면 new_card: 옛 카드는 지남(시계 + 시간이 지났어요), 새 카드가 아래에", async () => {
    const fresh: ConfirmCard = { ...payCard, say: "새로 받았어용. 다녀올까용?", consentToken: "tok2" };
    await renderChatHarness(<Screen />, {
      history: history(payCard),
      handlers: { "POST /api/errands/e1/confirm": { body: { next: "new_card", card: fresh } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "다녀와" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
    await waitFor(() => expect(screen.getByText(fresh.say)).toBeTruthy());
    expect(screen.getByLabelText("시간이 지났어요")).toBeTruthy();
    // 새 카드의 버튼만 살아 있다
    expect(screen.getAllByRole("button", { name: "다녀와" })).toHaveLength(1);
    expect(mockRouter.push).not.toHaveBeenCalledWith("/sign");
  });

  it("스트림으로 같은 심부름의 새 카드가 오면 눌러 두지 않은 옛 카드는 지남", async () => {
    const { push } = await renderChatHarness(<Screen />, { history: history(payCard) });
    await waitFor(() => expect(screen.getByText(payCard.say)).toBeTruthy());
    await push({ type: "confirm_card", card: { ...payCard, say: "다시 잡았어용.", consentToken: "tok9" } });
    await waitFor(() => expect(screen.getByLabelText("시간이 지났어요")).toBeTruthy());
  });

  it("바꿀래(focus)는 서버를 부르지 않고 카드는 살아 있다", async () => {
    const { app } = await renderChatHarness(<Screen />, { history: history(payCard) });
    await waitFor(() => expect(screen.getByRole("button", { name: "바꿀래" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "바꿀래" }));
    expect(screen.getByRole("button", { name: "다녀와" })).toBeTruthy();
    expect(app.mockApi.requests.filter((r) => r.key.startsWith("POST"))).toHaveLength(0);
  });

  it("끊김이면 서버를 부르는 버튼은 비활성 (눌러도 confirm 안 감)", async () => {
    useOnlineStore.setState({ online: false });
    const { app } = await renderChatHarness(<Screen />, { history: history(payCard) });
    await waitFor(() => expect(screen.getByRole("button", { name: "다녀와" })).toBeDisabled());
    await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
    expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(0);
  });

  it("응답을 네트워크 오류로 못 받으면 같은 키로 한 번만 다시 묻는다 (두 번째도 실패면 멈춘다)", async () => {
    const keys: (string | undefined)[] = [];
    const { app } = await renderChatHarness(<Screen />, {
      history: history(payCard),
      handlers: {
        "POST /api/errands/e1/confirm": ({ headers }) => {
          keys.push(headers["Idempotency-Key"]);
          throw new TypeError("network lost");
        },
      },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "다녀와" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
    await waitFor(() => expect(keys).toHaveLength(2));
    expect(keys[0]).toBeTruthy();
    expect(keys[1]).toBe(keys[0]);
    await waitFor(() => expect(screen.getByRole("button", { name: "다녀와" })).not.toBeDisabled());
    expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(2);
    // 사람이 다시 누르면 같은 키
    await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
    await waitFor(() => expect(keys).toHaveLength(4));
    expect(keys[2]).toBe(keys[0]);
  });

  it("서버가 오류로 답하면 다시 보내지 않고 카드는 그대로", async () => {
    const { app } = await renderChatHarness(<Screen />, {
      history: history(payCard),
      handlers: { "POST /api/errands/e1/confirm": { status: 502, body: { error: { code: "POUCHI_SUBMISSION_FAILED", message: "x" } } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "다녀와" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "다녀와" })).not.toBeDisabled());
    expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(1);
  });

  it("confirm 응답 grant: 이 카드는 씀(누른 글)이고 쓸 돈 시트가 열린다", async () => {
    await renderChatHarness(<Screen />, {
      history: history(payCard),
      handlers: { "POST /api/errands/e1/confirm": { body: { next: "grant", serviceId: "reserve-mock" } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "다녀와" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/grant/[serviceId]", params: { serviceId: "reserve-mock" } }));
    expect(screen.getByRole("button", { name: "다녀와" })).not.toBeDisabled();
  });
});

describe("막힘 카드 (Blocked, BlockedMore, BlockedMore2, NoFunds)", () => {
  const perPeriod = blockedCard({
    say: "못 갔어용. 주문 서비스에서 합쳐서 쓸 돈이 모자라용.",
    lines: [
      { label: "합쳐서 쓸 돈", value: "100,000원" },
      { label: "지금까지 씀", value: "96,500원" },
      { label: "이번 주문", value: "12,000원", tone: "danger", divider: false },
    ],
    notes: [{ icon: "shield", text: "보내기 전에 마루 체인에 물어봐서 돈은 안 나갔어요", chain: true }],
    primary: { label: "한도 늘리기", action: { do: "open", to: "perms/[serviceId]", id: "order-mock" } },
    secondary: { label: "그만둘래", action: { do: "decline" } },
  });

  it("기간 합계 초과: 서버 글, 줄, 방패 메모. 한도 늘리기는 내 권한 화면이 아직 없어 열지 않고, 눌린 글도 남기지 않는다", async () => {
    await renderChatHarness(<Screen />, { history: [item("e1", { type: "blocked", errandId: "e1", code: "CHAIN_SERVICE_PERIOD_LIMIT", card: perPeriod })] });
    await waitFor(() => expect(screen.getByText(perPeriod.say)).toBeTruthy());
    for (const text of ["합쳐서 쓸 돈", "100,000원", "지금까지 씀", "96,500원", "이번 주문", "12,000원", "보내기 전에 마루 체인에 물어봐서 돈은 안 나갔어요"]) expect(screen.getByText(text)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "한도 늘리기" }));
    expect(mockRouter.push).not.toHaveBeenCalled(); // perms/[serviceId] 화면은 없다 (M5)
    expect(screen.getByRole("button", { name: "한도 늘리기" })).not.toBeDisabled();
    expect(screen.queryByText("한도 늘리기")).toBeTruthy();
  });

  it("그만둘래 → decline → 카드는 씀(그만둘래)", async () => {
    const { app } = await renderChatHarness(<Screen />, {
      history: [item("e1", { type: "blocked", errandId: "e1", code: "CHAIN_SERVICE_PERIOD_LIMIT", card: perPeriod })],
      handlers: { "POST /api/errands/e1/decline": { body: { errand: errandView } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "그만둘래" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "그만둘래" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "한도 늘리기" })).toBeNull());
    expect(screen.getByLabelText("그만둘래")).toBeTruthy();
    expect(app.mockApi.count("POST /api/errands/e1/decline")).toBe(1);
  });

  it("한 번에 쓸 돈 넘음: 한도 늘리기(resume)가 같은 심부름의 새 확인 카드를 받고 이 카드는 씀", async () => {
    const perTx = blockedCard({ say: "62,000원이라 한 번에 쓸 돈 50,000원을 넘어서 못 갔어용.", primary: { label: "한도 늘리기", action: { do: "resume" } }, secondary: { label: "그만둘래", action: { do: "decline" } } });
    const over: ConfirmCard = { ...payCard, action: "limit", say: "올리고 다녀올까용?", primary: { label: "올리고 다녀와", action: { do: "confirm" } } };
    await renderChatHarness(<Screen />, {
      history: [item("e1", { type: "blocked", errandId: "e1", code: "CHAIN_PER_TX_LIMIT", card: perTx })],
      handlers: { "POST /api/errands/e1/resume": { body: { next: "new_card", card: over } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "한도 늘리기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "한도 늘리기" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "올리고 다녀와" })).toBeTruthy());
    expect(screen.queryByRole("button", { name: "한도 늘리기" })).toBeNull();
    expect(screen.getByLabelText("한도 늘리기")).toBeTruthy();
  });

  it("서비스 꺼짐: 켜러 가기는 쓸 돈 시트(grant)를 연다", async () => {
    const off = blockedCard({ say: "주문 서비스가 꺼져 있어서 못 갔어용.", primary: { label: "켜러 가기", action: { do: "open", to: "grant/[serviceId]", id: "order-mock" } }, secondary: { label: "그만둘래", action: { do: "decline" } } });
    await renderChatHarness(<Screen />, { history: [item("e1", { type: "blocked", errandId: "e1", code: "CHAIN_SERVICE_DISABLED", card: off })] });
    await waitFor(() => expect(screen.getByRole("button", { name: "켜러 가기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "켜러 가기" }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/grant/[serviceId]", params: { serviceId: "order-mock" } });
  });

  it("쉬는 중: 다시 깨우기는 prepare 뒤 sign 화면 (진동 impact light)", async () => {
    const paused = blockedCard({ say: "꽃용이가 쉬는 중이라 못 갔어용.", primary: { label: "다시 깨우기", action: { do: "unpause" } }, secondary: { label: "그만둘래", action: { do: "decline" } } });
    const { app } = await renderChatHarness(<Screen />, {
      history: [item("e1", { type: "blocked", errandId: "e1", code: "CHAIN_PAUSED", card: paused })],
      handlers: {
        "POST /api/perms/pause/prepare": { body: { sign: { mode: "request", requestId: "wake-1", title: "다시 깨우기", expiresAtMs: SOON() }, summary: [{ label: "꽃용이", value: "다시 깨우기" }] } },
        "POST /api/perms/pause/complete": { body: { paused: { chain: false, server: false } } },
      },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 깨우기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다시 깨우기" }));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/sign"));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/perms/pause/prepare")?.body).toEqual({ paused: false });
    await waitFor(() => expect(app.mockApi.count("POST /api/perms/pause/complete")).toBe(1));
    expect(app.haptics.impactLight).toHaveBeenCalledTimes(1);
  });

  it("본인 인증 안 됨: verify-identity를 쌓아 연다 (카드는 그대로)", async () => {
    const kyc = blockedCard({ say: "본인 인증을 해야 돈을 쓸 수 있어용.", primary: { label: "인증하러 가기", action: { do: "open", to: "verify-identity" } }, secondary: { label: "나중에", action: { do: "decline" } } });
    await renderChatHarness(<Screen />, { history: [item("e1", { type: "blocked", errandId: "e1", code: "CHAIN_KYC", card: kyc })] });
    await waitFor(() => expect(screen.getByRole("button", { name: "인증하러 가기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "인증하러 가기" }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/verify-identity" });
    expect(screen.getByRole("button", { name: "인증하러 가기" })).not.toBeDisabled();
  });

  it("잔액 부족: 지갑 채우기는 me/topup, 채운 뒤 새 확인 카드가 오면 막힘 카드는 씀(누른 글)", async () => {
    const noFunds = blockedCard({
      say: "지갑에 돈이 모자라서 못 갔어용.",
      lines: [{ label: "보증금", value: "20,000원" }, { label: "지갑에 있는 돈", value: "12,000원" }, { label: "모자란 돈", value: "8,000원", tone: "danger", divider: true }],
      primary: { label: "지갑 채우기", action: { do: "open", to: "me/topup" } },
      secondary: { label: "그만둘래", action: { do: "decline" } },
    });
    const { push, app } = await renderChatHarness(<Screen />, { history: [item("e1", { type: "blocked", errandId: "e1", code: "CHAIN_INSUFFICIENT_FUNDS", card: noFunds })] });
    await waitFor(() => expect(screen.getByRole("button", { name: "지갑 채우기" })).toBeTruthy());
    expect(screen.getByText("모자란 돈")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "지갑 채우기" }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/me/topup" });
    expect(screen.getByRole("button", { name: "지갑 채우기" })).toBeTruthy();
    await push({ type: "say", messageId: "m", text: "채웠어용! 이어서 다녀올까용?", errandId: "e1" });
    await push({ type: "confirm_card", card: { ...payCard, say: "강남 화로 보증금이에용." } });
    await waitFor(() => expect(screen.getByText("강남 화로 보증금이에용.")).toBeTruthy());
    expect(screen.getByLabelText("지갑 채우기")).toBeTruthy();
    expect(screen.queryByLabelText("시간이 지났어요")).toBeNull();
    expect(app.haptics.warning).not.toHaveBeenCalled();
  });

  it("스트림의 막힘 사건은 경고 진동 한 번", async () => {
    const { push, app } = await renderChatHarness(<Screen />);
    await push(blocked("CHAIN_SERVICE_PERIOD_LIMIT", perPeriod));
    await waitFor(() => expect(screen.getByText(perPeriod.say)).toBeTruthy());
    expect(app.haptics.warning).toHaveBeenCalledTimes(1);
  });

  it("못 감(failed) 판정은 경고 진동 한 번 (feedback.md)", async () => {
    const { push, app } = await renderChatHarness(<Screen />);
    await push({ type: "errand", errand: { ...errandView, status: "failed" } } as StoredChatEvent);
    await waitFor(() => expect(app.haptics.warning).toHaveBeenCalledTimes(1));
    expect(app.haptics.success).not.toHaveBeenCalled();
  });

  it("카드 버튼을 누르면 키보드를 내린다", async () => {
    const dismiss = jest.spyOn(Keyboard, "dismiss").mockImplementation(() => undefined);
    await renderChatHarness(<Screen />, { history: history(payCard) });
    await waitFor(() => expect(screen.getByRole("button", { name: "다녀와" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
    expect(dismiss).toHaveBeenCalled();
    dismiss.mockRestore();
  });

  it("confirm 응답 blocked: 카드가 대화에 들어오고, 같은 카드가 스트림으로 와도 하나", async () => {
    const card = blockedCard({ say: "잔액이 모자라요.", primary: { label: "그만둘래", action: { do: "decline" } } });
    const { push } = await renderChatHarness(<Screen />, {
      history: history(payCard),
      handlers: { "POST /api/errands/e1/confirm": { body: { next: "blocked", code: "CHAIN_INSUFFICIENT_FUNDS", card } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "다녀와" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다녀와" }));
    await waitFor(() => expect(screen.getByText("잔액이 모자라요.")).toBeTruthy());
    await push(blocked("CHAIN_INSUFFICIENT_FUNDS", card));
    expect(screen.getAllByText("잔액이 모자라요.")).toHaveLength(1);
  });
});

describe("평가 (OrderDone)", () => {
  const rating: StoredChatEvent = {
    type: "rating",
    errandId: "e1",
    say: "어땠어용?",
    options: [
      { label: "좋아", action: { do: "rate", face: 3 } },
      { label: "그저 그래", action: { do: "rate", face: 2 } },
      { label: "별로", action: { do: "rate", face: 1 } },
    ],
  };

  it("평가 말풍선은 글이 짧아도 너비 280, 안쪽 오른쪽 12 아래 12 (얼굴 칸이 찌그러지지 않는다), 누른 뒤에도 같다", async () => {
    await renderChatHarness(<Screen />, { history: [item("e1", rating)], handlers: { "POST /api/errands/e1/rate": { status: 204 } } });
    await waitFor(() => expect(screen.getByRole("radio", { name: "좋아" })).toBeTruthy());
    expect(screen.getByTestId("bubble")).toHaveStyle({ width: 280, paddingRight: 12, paddingBottom: 12 });
    await fireEvent.press(screen.getByRole("radio", { name: "좋아" }));
    await waitFor(() => expect(screen.getByTestId("rating-used")).toBeTruthy());
    expect(screen.getByTestId("bubble")).toHaveStyle({ width: 280 });
  });

  it("얼굴 칸을 누르면 rate를 보내고 그 칸 줄은 사라진다 (진동 없음)", async () => {
    const { app } = await renderChatHarness(<Screen />, { history: [item("e1", rating)], handlers: { "POST /api/errands/e1/rate": { status: 204 } } });
    await waitFor(() => expect(screen.getByRole("radio", { name: "좋아" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("radio", { name: "좋아" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/rate")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/errands/e1/rate")?.body).toEqual({ face: 3 });
    await waitFor(() => expect(screen.queryByRole("radio", { name: "좋아" })).toBeNull());
    // 씀: 칸 줄 자리에 체크와 누른 칸 글 (CardStates 보드의 씀 모양)
    expect(screen.getByTestId("rating-used")).toBeTruthy();
    expect(screen.getByText("좋아")).toBeTruthy();
    expect(app.haptics.impactLight).not.toHaveBeenCalled();
  });

  it("평가 보내기 실패는 칸 줄 그대로 다시 누를 수 있다", async () => {
    const { app } = await renderChatHarness(<Screen />, { history: [item("e1", rating)], handlers: { "POST /api/errands/e1/rate": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } } });
    await waitFor(() => expect(screen.getByRole("radio", { name: "별로" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("radio", { name: "별로" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/rate")).toBe(1));
    await waitFor(() => expect(screen.getByRole("radio", { name: "별로" })).not.toBeDisabled());
  });
});
