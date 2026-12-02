import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";
import type { ConfirmCard, LiveCardView, StoredChatEvent } from "@yongi/shared";
import { renderChatHarness, item } from "../../../testing/chat";
import { mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { useDraftStore } from "../store/draft-store";
import { ChatThreadContainer } from "./ChatThreadContainer";
import { ComposerContainer } from "./ComposerContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

function Screen() {
  return (
    <>
      <ChatThreadContainer />
      <ComposerContainer />
    </>
  );
}

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
  useDraftStore.setState({ draft: "", contextErrandId: undefined });
});

const card = (patch: Partial<ConfirmCard>): ConfirmCard => ({ errandId: "e1", action: "none", variant: "result", say: "안내", lines: [], notes: [], ...patch });
const confirmEvent = (c: ConfirmCard): StoredChatEvent => ({ type: "confirm_card", card: c });
const blockedEvent = (code: "CALL_NO_ANSWER" | "CALL_DECLINED_AI" | "CALL_DAILY_CAP" | "CALL_HOLD_TIMEOUT", c: ConfirmCard): StoredChatEvent => ({ type: "blocked", errandId: "e1", code, card: c });
const liveEvent = (patch: Partial<LiveCardView>): StoredChatEvent => ({ type: "live_card", live: { errandId: "e1", state: "calling", icon: "phone", title: "강남 화로와 통화 중", sub: "02-000-0000", ...patch } });
const base = (...events: StoredChatEvent[]) => [item("e00", { type: "user", text: "시킴" }), ...events.map((event, index) => item("e0" + String(index + 1), event))];

const callConfirm = card({
  action: "call",
  variant: "call",
  say: "이렇게 걸어도 될까용? 처음에 AI라고 먼저 밝힐게용.",
  lines: [{ label: "받는 곳", value: "강남 화로 02-000-0000" }, { label: "물어볼 것", value: "콜키지 되는지, 얼마인지" }, { label: "보이는 번호", value: "용이 전화번호 (회사 번호)" }],
  primary: { label: "걸어 줘", action: { do: "confirm" } },
  secondary: { label: "안 할래", action: { do: "decline" } },
  consentToken: "ctok",
  expiresAtMs: 1,
});

describe("전화 걸기 전 확인과 막힘 (CallConfirm, CallBlocked)", () => {
  it("걸어 줘: 확인 토큰 그대로, call_started면 카드는 씀 (서명 화면 없음, 진동 impact light)", async () => {
    const { app } = await renderChatHarness(<Screen />, {
      history: base(confirmEvent(callConfirm)),
      handlers: { "POST /api/errands/e1/confirm": { body: { next: "call_started", callRef: "c1" } } },
    });
    await waitFor(() => expect(screen.getByText("강남 화로 02-000-0000")).toBeTruthy());
    for (const text of ["받는 곳", "물어볼 것", "보이는 번호"]) expect(screen.getByText(text)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "걸어 줘" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/errands/e1/confirm")?.body).toEqual({ consentToken: "ctok" });
    await waitFor(() => expect(screen.queryByRole("button", { name: "걸어 줘" })).toBeNull());
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(app.haptics.impactLight).toHaveBeenCalledTimes(1);
  });

  it("시간대 밖: 내일 9시에 걸어 줘 → call_scheduled면 카드는 씀", async () => {
    const outside = card({
      action: "call",
      variant: "call",
      say: "지금은 전화할 수 없는 시간이에용. 내일 아침 9시에 걸까용?",
      lines: [{ label: "받는 곳", value: "강남 화로" }, { label: "걸 수 있는 시간", value: "오전 9시부터 오후 9시까지" }],
      primary: { label: "내일 9시에 걸어 줘", action: { do: "confirm" } },
      secondary: { label: "안 할래", action: { do: "decline" } },
      consentToken: "tok2",
      expiresAtMs: 1,
    });
    const { app } = await renderChatHarness(<Screen />, { history: base(blockedEvent("CALL_DAILY_CAP", outside)), handlers: { "POST /api/errands/e1/confirm": { body: { next: "call_scheduled", atMs: 1 } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "내일 9시에 걸어 줘" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "내일 9시에 걸어 줘" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "내일 9시에 걸어 줘" })).toBeNull());
    expect(screen.getByLabelText("내일 9시에 걸어 줘")).toBeTruthy(); // 씀 (누른 글)
    expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(1);
  });

  it("하루 상한: 흰 판 없이 버튼 하나, 알겠어는 보조 모양이고 글을 보낸다", async () => {
    const cap = card({ say: "오늘은 전화를 많이 했어용. 내일 다시 해 줄게용.", primary: { label: "알겠어", action: { do: "send", text: "알겠어" } } });
    const { requests } = await renderChatHarness(<Screen />, { history: base(blockedEvent("CALL_DAILY_CAP", cap)) });
    await waitFor(() => expect(screen.getByRole("button", { name: "알겠어" })).toBeTruthy());
    expect(screen.queryByTestId("panel")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "알겠어" }));
    await waitFor(() => expect(requests.filter((r) => r.method === "POST")).toHaveLength(1));
  });
});

describe("통화 진행 카드 (Call, CallDone, RefundWait, RefundCall, RefundHandoff, HandoffDone)", () => {
  const transcript = [
    { side: "yongi" as const, text: "첫 줄 AI 비서예요" },
    { side: "other" as const, text: "네, 말씀하세요." },
    { side: "yongi" as const, text: "와인 한 병 가져가도 될까요?" },
    { side: "other" as const, text: "네, 병당 만 원 받아요." },
    { side: "yongi" as const, text: "두 병 가져가도 될까요?" },
  ];

  it("통화 중: 마지막 4줄만, 용이 이름과 상대 이름이 앞에 붙고, 누르면 상세", async () => {
    await renderChatHarness(<Screen />, { history: base(liveEvent({ startedAtMs: Date.now() - 68000, transcript })) });
    await waitFor(() => expect(screen.getByText("강남 화로와 통화 중")).toBeTruthy());
    expect(screen.getByText("02-000-0000")).toBeTruthy();
    expect(screen.queryByText("첫 줄 AI 비서예요")).toBeNull();
    expect(screen.getAllByTestId("transcript-bubble")).toHaveLength(4);
    expect(screen.getByLabelText("상대: 네, 말씀하세요.")).toBeTruthy();
    expect(screen.getByLabelText("꽃용이: 두 병 가져가도 될까요?")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: /강남 화로와 통화 중/ }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/errands/[id]", params: { id: "e1" } });
  });

  it("자막이 아직 없으면 안쪽 판을 그리지 않는다", async () => {
    await renderChatHarness(<Screen />, { history: base(liveEvent({})) });
    await waitFor(() => expect(screen.getByText("강남 화로와 통화 중")).toBeTruthy());
    expect(screen.queryByTestId("panel")).toBeNull();
  });

  it("통화 끝: 요약 줄과 통화 내용 보기(서버 버튼 open)는 상세로", async () => {
    await renderChatHarness(<Screen />, {
      history: base(
        liveEvent({
          state: "done",
          title: "강남 화로와 통화 끝",
          sub: "1분 42초",
          lines: [{ label: "콜키지", value: "돼요, 병당 10,000원" }, { label: "예약", value: "금요일 7시 그대로" }],
          actions: [{ label: "통화 내용 보기", action: { do: "open", to: "errands/[id]", id: "e1" } }],
        }),
      ),
    });
    await waitFor(() => expect(screen.getByText("콜키지")).toBeTruthy());
    expect(screen.getByText("돼요, 병당 10,000원")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "통화 내용 보기" }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/errands/[id]", params: { id: "e1" } });
  });

  it("끊김이어도 통화 내용 보기(화면만 여는 open)는 눌린다", async () => {
    useOnlineStore.setState({ online: false });
    await renderChatHarness(<Screen />, { history: base(liveEvent({ state: "done", actions: [{ label: "통화 내용 보기", action: { do: "open", to: "errands/[id]", id: "e1" } }] })) });
    await waitFor(() => expect(screen.getByRole("button", { name: "통화 내용 보기" })).not.toBeDisabled());
  });

  it("RefundWait: 확인 줄과 그만 기다릴래 → hangup (확인 창 없음), 누른 뒤 다시 누르지 못한다", async () => {
    const { app } = await renderChatHarness(<Screen />, {
      history: base(
        liveEvent({
          state: "waiting",
          callRef: "c1",
          title: "고객센터 기다리는 중",
          checks: [{ state: "pass", text: "자동응답에서 환불 메뉴 골랐어요" }, { state: "wait", text: "상담원 연결 기다리는 중" }],
          actions: [{ label: "그만 기다릴래", action: { do: "hangup" } }],
        }),
      ),
      handlers: { "POST /api/calls/c1/hangup": { status: 204 } },
    });
    await waitFor(() => expect(screen.getByText("자동응답에서 환불 메뉴 골랐어요")).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "그만 기다릴래" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/calls/c1/hangup")).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "그만 기다릴래" })).toBeDisabled());
    expect(app.haptics.impactLight).not.toHaveBeenCalled();
  });

  it("hangup 실패는 busy만 풀고 다시 보내지 않는다", async () => {
    const { app } = await renderChatHarness(<Screen />, {
      history: base(liveEvent({ state: "waiting", callRef: "c1", actions: [{ label: "그만 기다릴래", action: { do: "hangup" } }] })),
      handlers: { "POST /api/calls/c1/hangup": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "그만 기다릴래" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "그만 기다릴래" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/calls/c1/hangup")).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "그만 기다릴래" })).not.toBeDisabled());
    expect(app.mockApi.count("POST /api/calls/c1/hangup")).toBe(1);
  });

  it("끊김이면 그만 기다릴래는 비활성", async () => {
    useOnlineStore.setState({ online: false });
    await renderChatHarness(<Screen />, { history: base(liveEvent({ state: "waiting", callRef: "c1", actions: [{ label: "그만 기다릴래", action: { do: "hangup" } }] })) });
    await waitFor(() => expect(screen.getByRole("button", { name: "그만 기다릴래" })).toBeDisabled());
  });

  it("RefundCall: 넘기기 띠는 서버가 handoff를 줄 때만. 내가 받을래 → handoff (진동 impact light)", async () => {
    const { app } = await renderChatHarness(<Screen />, {
      history: base(liveEvent({ callRef: "c1", transcript, handoff: { label: "상담원이 본인을 찾으면", button: { label: "내가 받을래", action: { do: "handoff" } } } })),
      handlers: { "POST /api/calls/c1/handoff": { body: { status: "handoff" } } },
    });
    await waitFor(() => expect(screen.getByText("상담원이 본인을 찾으면")).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "내가 받을래" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/calls/c1/handoff")).toBe(1));
    expect(app.haptics.impactLight).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole("button", { name: "내가 받을래" })).toBeDisabled());
  });

  it("사용자 번호가 없으면(handoff 없음) 넘기기 띠를 그리지 않는다", async () => {
    await renderChatHarness(<Screen />, { history: base(liveEvent({ callRef: "c1", transcript })) });
    await waitFor(() => expect(screen.getByText("강남 화로와 통화 중")).toBeTruthy());
    expect(screen.queryByTestId("handoff-bar")).toBeNull();
  });

  it("RefundHandoff: 넘기는 중 카드 아래 안내 한 줄은 서버 이름꼴(topic)로", async () => {
    await renderChatHarness(<Screen />, { history: base(liveEvent({ state: "handoff", title: "내 폰으로 넘기는 중", transcript: transcript.slice(0, 2) })) });
    await waitFor(() => expect(screen.getByText("내 폰으로 넘기는 중")).toBeTruthy());
    expect(screen.getByText("곧 전화가 와요. 받으면 꽃용이는 빠질게요")).toBeTruthy();
  });

  it("HandoffDone: 넘겼어요는 자막 판도 안내도 없다", async () => {
    await renderChatHarness(<Screen />, { history: base(liveEvent({ state: "done", title: "내 폰으로 넘겼어요", sub: "상담원과 직접 통화 중" })) });
    await waitFor(() => expect(screen.getByText("내 폰으로 넘겼어요")).toBeTruthy());
    expect(screen.queryByTestId("panel")).toBeNull();
    expect(screen.queryByText(/빠질게요/)).toBeNull();
  });
});

describe("통화 결과 카드 (CallNoAnswer, CallDeclined, RefundTimeout, RefundDone)", () => {
  it("안 받음: 다시 걸어 줘는 글을 보내 새 확인 카드를 받는다 (앱이 바로 걸지 않는다)", async () => {
    const noAnswer = card({
      say: "강남 화로가 전화를 안 받았어용.",
      lines: [{ label: "건 시각", value: "오후 3:12" }, { label: "기다린 시간", value: "40초" }],
      primary: { label: "다시 걸어 줘", action: { do: "send", text: "다시 걸어 줘" } },
      secondary: { label: "그만할래", action: { do: "send", text: "그만할래" } },
    });
    const { requests, app } = await renderChatHarness(<Screen />, { history: base(blockedEvent("CALL_NO_ANSWER", noAnswer)) });
    await waitFor(() => expect(screen.getByText("오후 3:12")).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다시 걸어 줘" }));
    await waitFor(() => expect(requests.filter((r) => r.method === "POST")).toHaveLength(1));
    expect(app.mockApi.requests.filter((r) => r.key.includes("/confirm"))).toHaveLength(0);
    await waitFor(() => expect(screen.queryByRole("button", { name: "다시 걸어 줘" })).toBeNull());
  });

  it("AI 거절: 전화 앱으로 걸기는 OS 전화 앱을 열고 카드는 살아 있다. 괜찮아는 씀", async () => {
    const declined = card({
      say: "AI 전화는 안 받는대용.",
      lines: [{ label: "가게", value: "강남 화로" }, { label: "번호", value: "02-000-0000" }],
      primary: { label: "전화 앱으로 걸기", action: { do: "dial", number: "02-000-0000" } },
      secondary: { label: "괜찮아", action: { do: "send", text: "괜찮아" } },
    });
    const { app } = await renderChatHarness(<Screen />, { history: base(blockedEvent("CALL_DECLINED_AI", declined)) });
    await waitFor(() => expect(screen.getByRole("button", { name: "전화 앱으로 걸기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "전화 앱으로 걸기" }));
    expect(app.links.openTel).toHaveBeenCalledWith("02-000-0000");
    expect(screen.getByRole("button", { name: "전화 앱으로 걸기" })).not.toBeDisabled();
    expect(app.mockApi.requests.filter((r) => r.key.startsWith("POST"))).toHaveLength(0);
  });

  it("RefundDone: 판 밖 종 메모(ink), 보조 먼저, 통화 내용 보기는 상세", async () => {
    const done = card({
      say: "통화 끝났어용! 환불 접수돼 있대용.",
      order: "secondary-first",
      lines: [{ label: "접수번호", value: "[접수번호]" }],
      notes: [{ icon: "bell", text: "돈 들어오면 알려 드릴게용", chain: false }],
      primary: { label: "고마워", action: { do: "send", text: "고마워" } },
      secondary: { label: "통화 내용 보기", action: { do: "open", to: "errands/[id]", id: "e1" } },
    });
    await renderChatHarness(<Screen />, { history: base(confirmEvent(done)) });
    await waitFor(() => expect(screen.getByText("돈 들어오면 알려 드릴게용")).toBeTruthy());
    expect(screen.getByText("[접수번호]")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "통화 내용 보기" }));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/errands/[id]", params: { id: "e1" } });
  });
});

describe("환불 전화 확인 (RefundConfirm)", () => {
  const refundConfirm = card({
    action: "call",
    variant: "call",
    say: "항공사 고객센터에 전화해서 환불 받아 볼게용. 이렇게 걸어도 될까용?",
    lines: [{ label: "받는 곳", value: "항공사 고객센터" }, { label: "부탁할 것", value: "취소한 항공권 환불" }],
    shareable: [{ key: "reservationNo", label: "예약번호", on: true }, { key: "name", label: "이름", on: true }],
    notes: [{ icon: "info", text: "상담원이 본인 통화를 원하면 바로 넘겨 드릴게용", chain: false }],
    primary: { label: "걸어 줘", action: { do: "confirm" } },
    secondary: { label: "안 할래", action: { do: "decline" } },
    consentToken: "rtok",
    expiresAtMs: 1,
  });

  it("말해도 되는 것 제목과 토글 둘(켬), 판 밖 넘기기 안내", async () => {
    await renderChatHarness(<Screen />, { history: base(confirmEvent(refundConfirm)) });
    await waitFor(() => expect(screen.getByText("상담원에게 말해도 되는 것")).toBeTruthy());
    expect(screen.getByRole("checkbox", { name: "예약번호" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "이름" })).toBeChecked();
    expect(screen.getByText("상담원이 본인 통화를 원하면 바로 넘겨 드릴게용")).toBeTruthy();
  });

  it("끈 항목은 빠지고 켠 key만 confirm에 실린다", async () => {
    const { app } = await renderChatHarness(<Screen />, {
      history: base(confirmEvent(refundConfirm)),
      handlers: { "POST /api/errands/e1/confirm": { body: { next: "call_started", callRef: "c1" } } },
    });
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "이름" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("checkbox", { name: "이름" }));
    expect(screen.getByRole("checkbox", { name: "이름" })).not.toBeChecked();
    await fireEvent.press(screen.getByRole("button", { name: "걸어 줘" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/errands/e1/confirm")?.body).toEqual({ consentToken: "rtok", shared: ["reservationNo"] });
  });

  it("보내는 중에는 토글을 바꾸지 않는다", async () => {
    let release: () => void = () => undefined;
    await renderChatHarness(<Screen />, {
      history: base(confirmEvent(refundConfirm)),
      handlers: { "POST /api/errands/e1/confirm": () => new Promise((resolve) => (release = () => resolve({ body: { next: "call_started", callRef: "c1" } }))) },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "걸어 줘" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "걸어 줘" }));
    await fireEvent.press(screen.getByRole("checkbox", { name: "이름" }));
    expect(screen.getByRole("checkbox", { name: "이름" })).toBeChecked();
    await act(async () => release());
  });
});

describe("통화 중 질문과 환불 확인 (RefundAsk, RefundCheck)", () => {
  const ask = card({
    say: "상담원이 생년월일을 물어용. 말해도 될까용?",
    lines: [{ label: "물어본 것", value: "생년월일" }],
    primary: { label: "말해 줘", action: { do: "answer", optionId: "allow" } },
    secondary: { label: "말하지 마", action: { do: "answer", optionId: "deny" } },
  });

  it("말해 줘 → answer { optionId }, 카드는 씀 (진동 없음, 확인 토큰 없음)", async () => {
    const { app } = await renderChatHarness(<Screen />, { history: base(confirmEvent(ask)), handlers: { "POST /api/errands/e1/answer": { body: { errand: { id: "e1", kind: "call_refund", status: "running", icon: "phone", title: "t", sub: "s", statusTag: { label: "하는 중", tone: "accent" }, struck: false, dayLabel: "오늘" } } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "말해 줘" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "말해 줘" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/answer")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/errands/e1/answer")?.body).toEqual({ optionId: "allow" });
    await waitFor(() => expect(screen.queryByRole("button", { name: "말해 줘" })).toBeNull());
    expect(screen.getByLabelText("말해 줘")).toBeTruthy();
    expect(app.haptics.impactLight).not.toHaveBeenCalled();
  });

  it("답 보내기 실패는 카드를 그대로 둔다 (다시 누를 수 있다)", async () => {
    const { app } = await renderChatHarness(<Screen />, { history: base(confirmEvent(ask)), handlers: { "POST /api/errands/e1/answer": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "말하지 마" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "말하지 마" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/answer")).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "말하지 마" })).not.toBeDisabled());
  });

  it("끊김이면 답 버튼은 비활성", async () => {
    useOnlineStore.setState({ online: false });
    await renderChatHarness(<Screen />, { history: base(confirmEvent(ask)) });
    await waitFor(() => expect(screen.getByRole("button", { name: "말해 줘" })).toBeDisabled());
  });
});

describe("예약 후보 고르기 (ReserveOptions)", () => {
  const options = card({
    say: "강남역 근처 세 곳 찾았어용. 어디로 할까용?",
    secondary: { label: "다른 데 찾아 줘", action: { do: "send", text: "다른 데 찾아 줘" } },
    options: [
      { id: "s1", icon: "reserve", title: "강남 화로", sub: "금요일 7시, 4명 자리 있음", strong: "보증금 20,000원", button: { label: "강남 화로", action: { do: "pick", optionId: "s1", text: "강남 화로로 해 줘" } } },
      { id: "s2", icon: "reserve", title: "역삼 숯불집", sub: "금요일 7시, 4명 자리 있음", strong: "보증금 30,000원", button: { label: "역삼 숯불집", action: { do: "pick", optionId: "s2", text: "역삼 숯불집으로 해 줘" } } },
    ],
  });

  it("줄마다 이름, 설명, 보증금이 한 버튼으로 읽힌다", async () => {
    await renderChatHarness(<Screen />, { history: base(confirmEvent(options)) });
    await waitFor(() => expect(screen.getByRole("button", { name: "강남 화로, 금요일 7시, 4명 자리 있음, 보증금 20,000원" })).toBeTruthy());
    expect(screen.getByRole("button", { name: "역삼 숯불집, 금요일 7시, 4명 자리 있음, 보증금 30,000원" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "다른 데 찾아 줘" })).toBeTruthy();
  });

  it("줄을 누르면 고른 글을 내 말풍선으로 바로 그리고 answer { optionId }. 줄은 남지만 누를 수 없고 고른 이름이 씀으로 남는다 (진동 없음)", async () => {
    const { app } = await renderChatHarness(<Screen />, {
      history: base(confirmEvent(options)),
      handlers: { "POST /api/errands/e1/answer": { body: { errand: { id: "e1", kind: "reservation", status: "running", icon: "reserve", title: "t", sub: "s", statusTag: { label: "하는 중", tone: "accent" }, struck: false, dayLabel: "오늘" } } } },
    });
    const name = "강남 화로, 금요일 7시, 4명 자리 있음, 보증금 20,000원";
    await waitFor(() => expect(screen.getByRole("button", { name })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name }));
    await waitFor(() => expect(screen.getByText("강남 화로로 해 줘")).toBeTruthy());
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/answer")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/errands/e1/answer")?.body).toEqual({ optionId: "s1" });
    await waitFor(() => expect(screen.getByRole("button", { name })).toBeDisabled());
    expect(screen.getByRole("button", { name: "역삼 숯불집, 금요일 7시, 4명 자리 있음, 보증금 30,000원" })).toBeDisabled();
    expect(screen.getByLabelText("강남 화로")).toBeTruthy();
    expect(app.haptics.impactLight).not.toHaveBeenCalled();
  });

  it("다른 데 찾아 줘는 글을 보내고 카드는 씀", async () => {
    const { requests } = await renderChatHarness(<Screen />, { history: base(confirmEvent(options)) });
    await waitFor(() => expect(screen.getByRole("button", { name: "다른 데 찾아 줘" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다른 데 찾아 줘" }));
    await waitFor(() => expect(requests.filter((r) => r.method === "POST")).toHaveLength(1));
  });

  it("끊김이면 줄과 버튼이 모두 비활성", async () => {
    useOnlineStore.setState({ online: false });
    await renderChatHarness(<Screen />, { history: base(confirmEvent(options)) });
    await waitFor(() => expect(screen.getByRole("button", { name: "다른 데 찾아 줘" })).toBeDisabled());
    expect(screen.getByRole("button", { name: /^강남 화로/ })).toBeDisabled();
  });

  it("자리 없음 대안(ReserveNoSeat)은 보통 확인 카드: 방패 문장은 판 안, 두 버튼", async () => {
    const noSeat = card({
      action: "pay",
      variant: "pay",
      say: "7시는 자리가 없고 7시 반은 돼용. 7시 반으로 잡을까용?",
      lines: [{ label: "시간", value: "12월 4일 금요일 저녁 7시 30분" }, { label: "보증금", value: "20,000원", tone: "strong", divider: true }],
      notes: [{ icon: "shield", text: "예약 서비스 권한 안이에요", chain: true }],
      primary: { label: "7시 반으로 해", action: { do: "confirm" } },
      secondary: { label: "다른 데 찾아 줘", action: { do: "send", text: "다른 데 찾아 줘" } },
      consentToken: "t",
      expiresAtMs: 1,
    });
    await renderChatHarness(<Screen />, { history: base(confirmEvent(noSeat)) });
    await waitFor(() => expect(screen.getByText("예약 서비스 권한 안이에요")).toBeTruthy());
    expect(screen.getByRole("button", { name: "7시 반으로 해" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "다른 데 찾아 줘" })).toBeTruthy();
  });
});

describe("통화 중 입력창 (CallInterject)", () => {
  const interjectLive = (extra: Partial<LiveCardView> = {}) => liveEvent({ callRef: "c1", interject: { callRef: "c1" }, transcript: [{ side: "other", text: "네, 말씀하세요." }], ...extra });

  it("끼어들기 모드: placeholder가 바뀌고, 보내면 interject로 가고(새 심부름 아님) 204 뒤 전했어요 줄", async () => {
    const { app, requests } = await renderChatHarness(<Screen />, { history: base(interjectLive()), handlers: { "POST /api/calls/c1/interject": { status: 204 } } });
    await waitFor(() => expect(screen.getByPlaceholderText("통화 중인 꽃용이에게 전하기")).toBeTruthy());
    await fireEvent.changeText(screen.getByPlaceholderText("통화 중인 꽃용이에게 전하기"), "와인 두 병이라고 전해 줘");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(screen.getByText("통화 중인 꽃용이에게 전했어요")).toBeTruthy());
    const posted = app.mockApi.requests.find((r) => r.key === "POST /api/calls/c1/interject");
    expect(posted?.body).toMatchObject({ text: "와인 두 병이라고 전해 줘" });
    expect((posted?.body as { clientMessageId: string }).clientMessageId.length).toBeGreaterThan(0);
    expect(screen.getByText("와인 두 병이라고 전해 줘")).toBeTruthy();
    expect(requests.filter((r) => r.method === "POST")).toHaveLength(0); // /chat/messages는 부르지 않는다
    expect(useDraftStore.getState().draft).toBe("");
  });

  it("보내기 실패: 말풍선은 남고 전했어요 줄은 없고 글이 입력칸에 되돌아온다", async () => {
    await renderChatHarness(<Screen />, { history: base(interjectLive()), handlers: { "POST /api/calls/c1/interject": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } } });
    await waitFor(() => expect(screen.getByPlaceholderText("통화 중인 꽃용이에게 전하기")).toBeTruthy());
    await fireEvent.changeText(screen.getByPlaceholderText("통화 중인 꽃용이에게 전하기"), "두 병이요");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(useDraftStore.getState().draft).toBe("두 병이요"));
    expect(screen.queryByText("통화 중인 꽃용이에게 전했어요")).toBeNull();
    expect(screen.getAllByText("두 병이요").length).toBeGreaterThanOrEqual(1);
  });

  it("통화가 끝나 interject가 사라지면 보통 입력창으로 돌아온다", async () => {
    const { push } = await renderChatHarness(<Screen />, { history: base(interjectLive()) });
    await waitFor(() => expect(screen.getByPlaceholderText("통화 중인 꽃용이에게 전하기")).toBeTruthy());
    await push(liveEvent({ state: "done", title: "강남 화로와 통화 끝" }), "e50");
    await waitFor(() => expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBeTruthy());
  });

  it("끊김이면 보내지 않는다 (submitBlocked)", async () => {
    useOnlineStore.setState({ online: false });
    const { app } = await renderChatHarness(<Screen />, { history: base(interjectLive()) });
    await waitFor(() => expect(screen.getByPlaceholderText("통화 중인 꽃용이에게 전하기")).toBeTruthy());
    await fireEvent.changeText(screen.getByPlaceholderText("통화 중인 꽃용이에게 전하기"), "한마디");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    expect(app.mockApi.count("POST /api/calls/c1/interject")).toBe(0);
    expect(useDraftStore.getState().draft).toBe("한마디");
  });

  it("기록에서 다시 열어도 끼어든 말풍선에 전했어요 줄 (via interject)", async () => {
    await renderChatHarness(<Screen />, { history: [item("e00", { type: "user", text: "와인 두 병이라고 전해 줘", clientMessageId: "m1", via: "interject" })] });
    await waitFor(() => expect(screen.getByText("통화 중인 꽃용이에게 전했어요")).toBeTruthy());
  });
});

describe("같은 키와 읽어 주기 (검토 반영)", () => {
  /** 앞 시험에서 늦게 끝난 요청의 알림이 섞이지 않게, 그 글만 센다 */
  const said = (spy: jest.SpyInstance, text: string): number => spy.mock.calls.filter((args) => args[0] === text).length;
  const keyOf = (headers: Record<string, string>): string => headers["Idempotency-Key"] ?? "";
  const failTwiceThen = (ok: () => { status?: number; body?: unknown }, seen: string[]) => {
    let attempts = 0;
    return ({ headers }: { headers: Record<string, string> }) => {
      attempts += 1;
      seen.push(keyOf(headers));
      if (attempts <= 2) throw new TypeError("network lost"); // 응답을 두 번 못 받는다
      return ok();
    };
  };

  it("handoff: 응답을 못 받고 다시 누르면 같은 Idempotency-Key", async () => {
    const seen: string[] = [];
    const { app } = await renderChatHarness(<Screen />, {
      history: base(liveEvent({ callRef: "c1", handoff: { label: "상담원이 본인을 찾으면", button: { label: "내가 받을래", action: { do: "handoff" } } } })),
      handlers: { "POST /api/calls/c1/handoff": failTwiceThen(() => ({ body: { status: "handoff" } }), seen) },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "내가 받을래" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "내가 받을래" }));
    await waitFor(() => expect(seen).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "내가 받을래" })).not.toBeDisabled());
    await fireEvent.press(screen.getByRole("button", { name: "내가 받을래" }));
    await waitFor(() => expect(seen).toHaveLength(3));
    expect(new Set(seen).size).toBe(1);
    expect(seen[0]).not.toBe("");
    expect(app.mockApi.count("POST /api/calls/c1/handoff")).toBe(3);
  });

  it("hangup, answer도 같은 키", async () => {
    const hang: string[] = [];
    const ans: string[] = [];
    const ask = card({ say: "물어용", primary: { label: "말해 줘", action: { do: "answer", optionId: "allow" } }, secondary: { label: "말하지 마", action: { do: "answer", optionId: "deny" } } });
    await renderChatHarness(<Screen />, {
      history: base(liveEvent({ state: "waiting", callRef: "c1", actions: [{ label: "그만 기다릴래", action: { do: "hangup" } }] }), confirmEvent(ask)),
      handlers: {
        "POST /api/calls/c1/hangup": failTwiceThen(() => ({ status: 204 }), hang),
        "POST /api/errands/e1/answer": failTwiceThen(() => ({ body: { errand: {} } }), ans),
      },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "그만 기다릴래" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "그만 기다릴래" }));
    await waitFor(() => expect(hang).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "그만 기다릴래" })).not.toBeDisabled());
    await fireEvent.press(screen.getByRole("button", { name: "그만 기다릴래" }));
    await waitFor(() => expect(hang).toHaveLength(3));
    expect(new Set(hang).size).toBe(1);
    await fireEvent.press(screen.getByRole("button", { name: "말해 줘" }));
    await waitFor(() => expect(ans).toHaveLength(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "말해 줘" })).not.toBeDisabled());
    await fireEvent.press(screen.getByRole("button", { name: "말해 줘" }));
    await waitFor(() => expect(ans).toHaveLength(3));
    expect(new Set(ans).size).toBe(1);
  });

  it("환불 확인: 응답을 못 받은 뒤에는 토글을 못 바꾸고, 다시 누르면 같은 키와 같은 shared", async () => {
    const seen: string[] = [];
    const bodies: unknown[] = [];
    const refund = card({
      action: "call",
      variant: "call",
      say: "걸어도 될까용?",
      shareable: [{ key: "a", label: "예약번호", on: true }, { key: "b", label: "이름", on: true }],
      primary: { label: "걸어 줘", action: { do: "confirm" } },
      secondary: { label: "안 할래", action: { do: "decline" } },
      consentToken: "rtok",
      expiresAtMs: 1,
    });
    let attempts = 0;
    await renderChatHarness(<Screen />, {
      history: base(confirmEvent(refund)),
      handlers: {
        "POST /api/errands/e1/confirm": ({ headers, body }) => {
          attempts += 1;
          seen.push(keyOf(headers));
          bodies.push(body);
          if (attempts <= 2) throw new TypeError("network lost");
          return { body: { next: "call_started", callRef: "c1" } };
        },
      },
    });
    await waitFor(() => expect(screen.getByRole("checkbox", { name: "이름" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "걸어 줘" }));
    await waitFor(() => expect(attempts).toBe(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "걸어 줘" })).not.toBeDisabled());
    await fireEvent.press(screen.getByRole("checkbox", { name: "이름" })); // 키가 남아 있어 바꾸지 못한다
    expect(screen.getByRole("checkbox", { name: "이름" })).toBeChecked();
    await fireEvent.press(screen.getByRole("button", { name: "걸어 줘" }));
    await waitFor(() => expect(attempts).toBe(3));
    expect(new Set(seen).size).toBe(1);
    expect(new Set(bodies.map((b) => JSON.stringify(b))).size).toBe(1);
  });

  it("pick: 실패하면 말풍선에 실패 표시, 다시 누르면 말풍선은 하나", async () => {
    const options = card({
      action: "none",
      variant: "result",
      say: "어디로 할까용?",
      options: [{ id: "s1", title: "강남 화로", button: { label: "강남 화로", action: { do: "pick", optionId: "s1", text: "강남 화로로 해 줘" } } }],
    });
    let attempts = 0;
    await renderChatHarness(<Screen />, {
      history: base(confirmEvent(options)),
      handlers: { "POST /api/errands/e1/answer": () => (++attempts === 1 ? { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } : { body: { errand: {} } }) },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "강남 화로" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "강남 화로" }));
    await waitFor(() => expect(attempts).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "강남 화로" })).not.toBeDisabled());
    expect(screen.getAllByText("강남 화로로 해 줘")).toHaveLength(1);
    await fireEvent.press(screen.getByRole("button", { name: "강남 화로" }));
    await waitFor(() => expect(attempts).toBe(2));
    expect(screen.getAllByText("강남 화로로 해 줘")).toHaveLength(1);
  });

  it("전했어요 줄은 나타날 때 한 번 읽어 주고, 기록을 다시 여는 것은 읽지 않는다", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    await renderChatHarness(<Screen />, { history: [item("e00", { type: "user", text: "옛 말", clientMessageId: "m0", via: "interject" })] });
    await waitFor(() => expect(screen.getByText("통화 중인 꽃용이에게 전했어요")).toBeTruthy());
    await act(async () => undefined);
    const before = said(announce, "통화 중인 꽃용이에게 전했어요");
    await act(async () => undefined);
    expect(said(announce, "통화 중인 꽃용이에게 전했어요")).toBe(before); // 다시 연 기록은 새로 읽지 않는다
    announce.mockRestore();
  });

  it("끼어들기가 전해지면 전했어요 줄을 한 번 읽어 준다", async () => {
    const spy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    await renderChatHarness(<Screen />, { history: base(liveEvent({ callRef: "c1", interject: { callRef: "c1" } })), handlers: { "POST /api/calls/c1/interject": { status: 204 } } });
    await waitFor(() => expect(screen.getByPlaceholderText("통화 중인 꽃용이에게 전하기")).toBeTruthy());
    await act(async () => undefined);
    const before = said(spy, "통화 중인 꽃용이에게 전했어요");
    await fireEvent.changeText(screen.getByPlaceholderText("통화 중인 꽃용이에게 전하기"), "두 병");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(said(spy, "통화 중인 꽃용이에게 전했어요")).toBe(before + 1));
    spy.mockRestore();
  });

  it("넘기는 중 안내는 카드가 넘기는 중으로 바뀔 때 한 번 읽어 준다", async () => {
    const spy = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    const { push } = await renderChatHarness(<Screen />, { history: base(liveEvent({ callRef: "c1" })) });
    await waitFor(() => expect(screen.getByText("강남 화로와 통화 중")).toBeTruthy());
    await push(liveEvent({ state: "handoff", title: "내 폰으로 넘기는 중" }), "e60");
    await waitFor(() => expect(said(spy, "곧 전화가 와요. 받으면 꽃용이는 빠질게요")).toBe(1));
    spy.mockRestore();
  });
});

describe("물음이 여럿 (questionId)", () => {
  it("물음마다 questionId가 answer에 실리고 키도 다르다 (한 심부름에 물음 둘)", async () => {
    const bodies: unknown[] = [];
    const keys: string[] = [];
    const ask = (id: string, text: string): ConfirmCard =>
      card({ errandId: "e1", say: text, primary: { label: "말해 줘 " + id, action: { do: "answer", optionId: "allow", questionId: id } }, secondary: { label: "말하지 마 " + id, action: { do: "answer", optionId: "deny", questionId: id } } });
    await renderChatHarness(<Screen />, {
      history: base(confirmEvent(ask("q1", "생년월일 말해도 될까용?")), confirmEvent(ask("q2", "이름 말해도 될까용?"))),
      handlers: { "POST /api/errands/e1/answer": ({ body, headers }) => (bodies.push(body), keys.push(headers["Idempotency-Key"] ?? ""), { body: { errand: {} } }) },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "말해 줘 q1" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "말해 줘 q1" }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "말해 줘 q2" })).not.toBeDisabled());
    await fireEvent.press(screen.getByRole("button", { name: "말해 줘 q2" }));
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies).toEqual([{ optionId: "allow", questionId: "q1" }, { optionId: "allow", questionId: "q2" }]);
    expect(new Set(keys).size).toBe(2);
  });
});
