import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ConfirmCard, StoredChatEvent } from "@yongi/shared";
import { renderChatHarness, item } from "../../../testing/chat";
import { mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { useSignStore } from "../../sign/sign-store";
import { ChatThreadContainer } from "./ChatThreadContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(() => {
  resetRouter();
  useSignStore.setState({ current: undefined });
  useOnlineStore.setState({ online: true });
});

const card = (patch: Partial<ConfirmCard>): ConfirmCard => ({ errandId: "e1", action: "pay", variant: "pay", say: "안내", lines: [], notes: [], ...patch });
const confirmEvent = (c: ConfirmCard): StoredChatEvent => ({ type: "confirm_card", card: c });
const history = (c: ConfirmCard) => [item("e00", { type: "user", text: "시킴" }), item("e01", confirmEvent(c))];

describe("구독 (Recurring, SubRound)", () => {
  const recurring = card({
    action: "limit",
    variant: "limit",
    say: "매주 월요일 아침 8시에 아메리카노를 시킬게용. 결제 전에는 매번 물어볼게용.",
    lines: [{ label: "언제", value: "매주 월요일 8시" }, { label: "한 번에", value: "4,500원", tone: "strong" }, { label: "기간", value: "12월 28일까지" }],
    notes: [{ icon: "shield", text: "끝나면 저절로 멈추고 더 안 나가요", chain: true }],
    primary: { label: "정하고 시작", action: { do: "confirm" } },
    secondary: { label: "다음에", action: { do: "decline" } },
    consentToken: "rt",
    expiresAtMs: 1,
  });

  it("처음 걸기: 줄 셋, 방패 문장, 두 버튼. 정하고 시작은 확인 뒤 서명 화면으로", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: history(recurring),
      handlers: { "POST /api/errands/e1/confirm": { body: { next: "sign", step: { sign: { mode: "request", requestId: "r1", title: "구독", expiresAtMs: Date.now() + 600000 }, summary: [{ label: "서비스", value: "커피 구독" }] } } } },
    });
    await waitFor(() => expect(screen.getByText("매주 월요일 8시")).toBeTruthy());
    for (const text of ["언제", "한 번에", "4,500원", "기간", "12월 28일까지", "끝나면 저절로 멈추고 더 안 나가요"]) expect(screen.getByText(text)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "정하고 시작" }));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/sign"));
    expect(app.haptics.impactLight).toHaveBeenCalledTimes(1);
  });

  it("다음에는 decline", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, { history: history(recurring), handlers: { "POST /api/errands/e1/decline": { body: { errand: { id: "e1", kind: "subscription_charge", status: "cancelled", icon: "order", title: "t", sub: "s", statusTag: { label: "취소", tone: "muted" }, struck: true, dayLabel: "오늘" } } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "다음에" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다음에" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/decline")).toBe(1));
  });

  it("회차: 건너뜀(씀)은 누른 글, 새 회차 카드는 살아 있고 다른 errandId", async () => {
    const round = (errandId: string, when: string) =>
      card({
        errandId,
        say: "이번 주 아메리카노 4,500원 결제할까용?",
        lines: [{ label: "언제", value: when }, { label: "한 번에", value: "4,500원", tone: "strong" }],
        notes: [{ icon: "shield", text: "커피 구독 권한 안이에요", chain: true }],
        primary: { label: "결제해", action: { do: "confirm" } },
        secondary: { label: "이번 주는 건너뛸래", action: { do: "decline" } },
        consentToken: "tok-" + errandId,
        expiresAtMs: 1,
      });
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: [
        item("e01", confirmEvent(round("r1", "11월 30일"))),
        // 안 눌러서 저절로 건너뜀: 회차 심부름이 취소되면 그 카드는 지남
        item("e02", { type: "errand", errand: { id: "r1", kind: "subscription_charge", status: "cancelled", icon: "order", title: "t", sub: "s", statusTag: { label: "취소", tone: "muted" }, struck: true, dayLabel: "오늘" } }),
        item("e03", { type: "say", messageId: "m", text: "이번 주는 건너뛰었어용." }),
        item("e04", confirmEvent(round("r2", "12월 7일"))),
      ],
      handlers: { "POST /api/errands/r2/decline": { body: { errand: { id: "r2", kind: "subscription_charge", status: "cancelled", icon: "order", title: "t", sub: "s", statusTag: { label: "취소", tone: "muted" }, struck: true, dayLabel: "오늘" } } } },
    });
    await waitFor(() => expect(screen.getByText("12월 7일")).toBeTruthy());
    expect(screen.getAllByRole("button", { name: "결제해" })).toHaveLength(1); // 옛 회차 카드는 지남이라 버튼이 없다
    await fireEvent.press(screen.getByRole("button", { name: "이번 주는 건너뛸래" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/r2/decline")).toBe(1));
    await waitFor(() => expect(screen.getByLabelText("이번 주는 건너뛸래")).toBeTruthy());
  });
});

describe("열차 (Train, TrainPick)", () => {
  const train = card({
    say: "토요일 아침 표 찾았어용. 이걸로 할까용?",
    train: { dep: { time: "08:00", station: "서울" }, arr: { time: "10:40", station: "부산" }, trainType: "KTX" },
    lines: [{ label: "날짜", value: "12월 5일 토요일" }, { label: "좌석", value: "일반실 2장, 나란히" }, { label: "합계", value: "[요금]", tone: "strong" }],
    notes: [{ icon: "shield", text: "교통 서비스 권한 안이에요", chain: true }],
    primary: { label: "이걸로 예매", action: { do: "confirm" } },
    secondary: { label: "다른 시간", action: { do: "send", text: "다른 시간" } },
    consentToken: "tt",
    expiresAtMs: 1,
  });

  it("Train: 열차 줄(출발, 도착 읽기)과 줄, 방패 문장, 연습 예매 표시는 mockNote가 있을 때만", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: history(train) });
    await waitFor(() => expect(screen.getByTestId("train-leg")).toBeTruthy());
    expect(screen.getByLabelText("서울 08:00 출발, 부산 10:40 도착, KTX")).toBeTruthy();
    for (const text of ["날짜", "12월 5일 토요일", "[요금]", "교통 서비스 권한 안이에요"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText("연습 예매예요. 진짜 표가 아니에요")).toBeNull();
  });

  it("목 예매: mockNote는 흰 판 맨 위 한 줄", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: history({ ...train, mockNote: "연습 예매예요. 진짜 표가 아니에요" }) });
    await waitFor(() => expect(screen.getByText("연습 예매예요. 진짜 표가 아니에요")).toBeTruthy());
  });

  const pick = card({
    action: "none",
    variant: "result",
    say: "토요일 아침 부산 가는 열차예용. 어느 걸로 할까용?",
    mockNote: "연습 예매예요. 진짜 표가 아니에요",
    secondary: { label: "다른 날로", action: { do: "send", text: "다른 날로" } },
    options: [
      { id: "t1", train: { dep: { time: "08:00", station: "서울" }, arr: { time: "10:40", station: "부산" }, trainType: "KTX" }, button: { label: "8시 열차", action: { do: "pick", optionId: "t1", text: "8시 열차로 해 줘" } } },
      { id: "t2", train: { dep: { time: "08:30", station: "서울" }, arr: { time: "11:05", station: "부산" }, trainType: "KTX" }, button: { label: "8시 반 열차", action: { do: "pick", optionId: "t2", text: "8시 반 열차로 해 줘" } } },
    ],
  });

  it("TrainPick: 줄마다 열차 읽기 글, 누르면 고른 글 말풍선과 answer, 고른 줄 글이 씀으로 남는다 (진동 없음)", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: history(pick),
      handlers: { "POST /api/errands/e1/answer": { body: { errand: { id: "e1", kind: "train", status: "running", icon: "train", title: "t", sub: "s", statusTag: { label: "하는 중", tone: "accent" }, struck: false, dayLabel: "오늘" } } } },
    });
    await waitFor(() => expect(screen.getByText("연습 예매예요. 진짜 표가 아니에요")).toBeTruthy());
    const row = screen.getByRole("button", { name: "서울 08:00 출발, 부산 10:40 도착, KTX" });
    await fireEvent.press(row);
    await waitFor(() => expect(screen.getByText("8시 열차로 해 줘")).toBeTruthy());
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/answer")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/errands/e1/answer")?.body).toEqual({ optionId: "t1" });
    expect(app.haptics.impactLight).not.toHaveBeenCalled();
  });

  it("진짜 예매(mockNote 없음)면 맨 위 줄을 그리지 않는다", async () => {
    const { mockNote: _m, ...real } = pick;
    await renderChatHarness(<ChatThreadContainer />, { history: history(real) });
    await waitFor(() => expect(screen.getByRole("button", { name: "다른 날로" })).toBeTruthy());
    expect(screen.queryByText("연습 예매예요. 진짜 표가 아니에요")).toBeNull();
  });
});

describe("먼저 제안 (Calendar, CalendarConnected, CalendarExpired)", () => {
  const suggestion = (id: string, patch: Partial<ConfirmCard>): StoredChatEvent => ({
    type: "suggestion",
    suggestion: { id, card: { errandId: "x" + id, action: "none", variant: "suggest", say: "캘린더에 금요일 송년회가 있는데 아직 장소가 없어용. 자리 잡아 둘까용?", lines: [], notes: [], offer: { icon: "calendar", title: "팀 송년회", sub: "12월 4일 금요일 저녁 7시, 4명", note: "구글 캘린더에서 봤어용" }, primary: { label: "잡아 줘", action: { do: "accept" } }, secondary: { label: "괜찮아", action: { do: "dismiss" } }, ...patch } },
  });

  it("제안 카드: 상품 줄과 두 버튼. 잡아 줘는 accept (진동 impact light), 카드는 씀", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: [item("e01", suggestion("s1", {}))],
      handlers: { "POST /api/suggestions/s1/accept": { body: { errand: { id: "n1", kind: "reservation", status: "planning", icon: "reserve", title: "t", sub: "s", statusTag: { label: "하는 중", tone: "accent" }, struck: false, dayLabel: "오늘" } } } },
    });
    await waitFor(() => expect(screen.getByText("팀 송년회")).toBeTruthy());
    expect(screen.getByText("구글 캘린더에서 봤어용")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "잡아 줘" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/suggestions/s1/accept")).toBe(1));
    expect(app.haptics.impactLight).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole("button", { name: "잡아 줘" })).toBeNull());
  });

  it("괜찮아는 dismiss 204 뒤 카드를 목록에서 뺀다 (진동 없음)", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", suggestion("s1", {}))], handlers: { "POST /api/suggestions/s1/dismiss": { status: 204 } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "괜찮아" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "괜찮아" }));
    await waitFor(() => expect(screen.queryByText("팀 송년회")).toBeNull());
    expect(app.haptics.impactLight).not.toHaveBeenCalled();
  });

  it("수락 실패는 카드를 그대로 둔다 (자동 재시도 없음)", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", suggestion("s1", {}))], handlers: { "POST /api/suggestions/s1/accept": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "잡아 줘" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "잡아 줘" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/suggestions/s1/accept")).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "잡아 줘" })).not.toBeDisabled());
    expect(app.mockApi.count("POST /api/suggestions/s1/accept")).toBe(1);
  });

  it("끊김이면 버튼은 비활성", async () => {
    useOnlineStore.setState({ online: false });
    await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", suggestion("s1", {}))] });
    await waitFor(() => expect(screen.getByRole("button", { name: "잡아 줘" })).toBeDisabled());
  });

  const expiredCard = () =>
    suggestion("s2", {
      say: "구글 캘린더 연결이 끊겼어용. 다시 연결할까용?",
      offer: undefined,
      lines: [{ label: "연결", value: "구글 캘린더" }, { label: "멈춘 일", value: "일정 보고 미리 챙기기" }],
      primary: { label: "다시 연결", action: { do: "connect", serviceId: "google-calendar" } },
      secondary: { label: "나중에", action: { do: "dismiss" } },
    });

  it("연결 끊김 카드: 다시 연결은 구글 창 뒤 교환(POST)을 한 번 부르고 목록을 다시 읽고 씀으로 둔다. 진동 없음", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: [item("e01", expiredCard())],
      handlers: { "POST /api/connections/google/exchange": { body: { connection: { id: "c1", serviceId: "google-calendar", status: "connected" } } }, "GET /api/services": { body: { services: [] } } },
    });
    await waitFor(() => expect(screen.getByText("일정 보고 미리 챙기기")).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다시 연결" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/connections/google/exchange")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/connections/google/exchange")?.body).toEqual({ code: "auth-code", codeVerifier: "verifier", redirectUri: "com.googleusercontent.apps.test:/oauthredirect" });
    expect(app.google.authorize).toHaveBeenCalledTimes(1);
    expect(app.haptics.impactLight).not.toHaveBeenCalled();
  });

  it("연결 끊김 카드: 창을 닫으면 서버를 부르지 않고 카드는 살아 있다", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", expiredCard())] });
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 연결" })).toBeTruthy());
    app.google.authorize.mockResolvedValueOnce(null);
    await fireEvent.press(screen.getByRole("button", { name: "다시 연결" }));
    await waitFor(() => expect(app.google.authorize).toHaveBeenCalledTimes(1));
    expect(app.mockApi.requests.filter((r) => r.key.startsWith("POST"))).toHaveLength(0);
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 연결" })).not.toBeDisabled());
  });

  it("연결 끊김 카드: 교환이 실패하면 자동으로 다시 보내지 않고 카드는 그대로", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: [item("e01", expiredCard())],
      handlers: { "POST /api/connections/google/exchange": { status: 400, body: { error: { code: "VALIDATION", message: "x" } } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 연결" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다시 연결" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/connections/google/exchange")).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 연결" })).not.toBeDisabled());
    expect(app.mockApi.count("POST /api/connections/google/exchange")).toBe(1);
  });

  it("연결 끊김 카드: 창이 떠 있는 동안 나중에는 비활성이고, 창 오류는 서버를 부르지 않는다", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", expiredCard())] });
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 연결" })).toBeTruthy());
    let finish: (() => void) | undefined;
    app.google.authorize.mockImplementationOnce(() => new Promise((_resolve, reject) => void (finish = () => reject(new Error("창 오류")))));
    await fireEvent.press(screen.getByRole("button", { name: "다시 연결" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "나중에" })).toBeDisabled());
    finish?.();
    await waitFor(() => expect(screen.getByRole("button", { name: "나중에" })).not.toBeDisabled());
    expect(app.mockApi.requests.filter((r) => r.key.startsWith("POST"))).toHaveLength(0);
  });

  it("연결 끊김 카드: 끊김이면 다시 연결은 비활성", async () => {
    useOnlineStore.setState({ online: false });
    await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", expiredCard())] });
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 연결" })).toBeDisabled());
  });
});

describe("앱을 열 때 먼저 제안 읽기 (GET /suggestions)", () => {
  const sg = (id: string) => ({ id, card: { errandId: "x" + id, action: "none" as const, variant: "suggest" as const, say: "제안 " + id, lines: [], notes: [], primary: { label: "잡아 줘 " + id, action: { do: "accept" as const } } } });

  it("기록에 없는 제안만 목록에 더한다 (기록에 있는 것은 두 번 그리지 않는다)", async () => {
    await renderChatHarness(<ChatThreadContainer />, {
      history: [item("e01", { type: "suggestion", suggestion: sg("s1") })],
      handlers: { "GET /api/suggestions": { body: { suggestions: [sg("s1"), sg("s2")] } } },
    });
    await waitFor(() => expect(screen.getByText("제안 s2")).toBeTruthy());
    expect(screen.getAllByText("제안 s1")).toHaveLength(1);
  });
});
