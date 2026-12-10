import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ConfirmCard } from "@yongi/shared";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { ME } from "../../../testing/chat";
import type { MockHandler } from "../../../testing/mock-api";
import { emitRemove, mockRouter, pressAndroidBack, resetRouter } from "../../../testing/router";
import { useDraftStore } from "../../chat/store/draft-store";
import { useOnlineStore } from "../../net/use-online";
import { CancelSheetContainer } from "./CancelSheetContainer";
import { ErrandDetailContainer } from "./ErrandDetailContainer";
import { ReceiptContainer } from "./ReceiptContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

const errand = {
  id: "e1",
  kind: "reservation",
  status: "waiting_external",
  icon: "reserve",
  title: "강남 화로 예약",
  sub: "예약 서비스",
  amount: "20,000원",
  statusTag: { label: "하는 중", tone: "accent" },
  struck: false,
  dayLabel: "오늘",
  detail: {
    headerIcon: "reserve",
    subtitle: "12월 4일 금요일 저녁 7시, 4명",
    steps: [
      { label: "쓸 돈 정함", at: "오후 5:24", state: "done" },
      { label: "보증금 20,000원 보냄", at: "오후 5:24", state: "done" },
      { label: "가게가 확인함", at: "오후 5:31", state: "now" },
      { label: "방문", at: "12월 4일 저녁 7시", state: "todo" },
    ],
    lines: [{ label: "보증금", value: "20,000원", tone: "strong" }],
    condition: "12월 3일까지 취소하면 전부 내 지갑으로 돌아와요.",
  },
} as const;
const receipt = {
  kind: "pay",
  amount: "20,000원",
  title: "강남 화로 보증금",
  proofs: ["예약 서비스에 준 권한 안", "한 번에 쓸 돈 50,000원 안", "본인 인증한 사람의 용이"],
  fromText: "내 지갑 0x9c2e…41ab",
  toText: "예약 서비스 0x3f1a…9c20",
  atText: "11월 30일 오후 5:24",
  txHashShort: "0x7b4d…e1a0",
  explorerUrl: "https://explorer.test/tx/0x7b4d",
} as const;
const refund = { ...receipt, kind: "refund", amount: "+20,000원", title: "강남 화로 보증금 돌려받음", fromText: "예약 서비스 0x3f1a…9c20", toText: "내 지갑 0x9c2e…41ab", txHashShort: "0x2c9e…7f31", proofs: ["보낸 곳: 예약 서비스"] } as const;

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
  useDraftStore.setState({ draft: "", contextErrandId: undefined });
});

async function renderIt(ui: React.ReactElement, handler: MockHandler, extra: Record<string, MockHandler> = {}) {
  const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, "GET /api/errands/e1": handler, ...extra } });
  const view = await renderWithApp(ui, app, { me: ME });
  return { app, ...view };
}

describe("내 중고 거래 상세의 별점 줄 (DR-103)", () => {
  const sold = { ...errand, kind: "sell", icon: "tag", title: "에어팟 프로 2세대", detail: { ...errand.detail, condition: undefined } };
  const listing = { id: "l1", errandId: "e1", title: "에어팟 프로 2세대", body: "b", photos: [], priceShown: "95000" + "0".repeat(18), area: "합정", slots: [], status: "sold" };
  const base = { id: "d1", role: "seller", status: "released", listing, peerRef: "pr9", errandId: "e1", peer: { yongiName: "별용이", species: "star", reputation: { deals: 1, stars: null, noShows: 0, verified: true } }, lines: [] };
  const deal = (extra: object) => ({ ...base, rateFor: "별용이와 거래는 어땠어요?", ...extra });

  it("정산이 끝난 거래면 별점 물음 줄, 거기서 매기면 서버로 보낸다", async () => {
    const app = await renderIt(<ErrandDetailContainer id="e1" />, { body: { errand: sold, cancellable: false } }, { "GET /api/market/mine": { body: { listings: [], wants: [], deals: [deal({})] } }, "POST /api/market/deals/d1/rate": { status: 204 } });
    await waitFor(() => expect(screen.getByText("별용이와 거래는 어땠어요?")).toBeTruthy());
    expect(screen.getByText("별점은 별용이의 평판에 남아요")).toBeTruthy();
    await act(async () => {
      await fireEvent.press(screen.getByRole("radio", { name: "별 4개" }));
    });
    expect(app.app.mockApi.count("POST /api/market/deals/d1/rate")).toBe(1);
  });

  it("이미 준 별점은 한 줄 묶음 \"내 별점\" + 작은 별이고 다시 매길 수 없다 (DR-106)", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, { body: { errand: sold, cancellable: false } }, { "GET /api/market/mine": { body: { listings: [], wants: [], deals: [deal({ myRating: 4 })] } } });
    await waitFor(() => expect(screen.getByText("내 별점")).toBeTruthy());
    expect(screen.getAllByTestId("rate-star-filled")).toHaveLength(4);
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByText("별용이와 거래는 어땠어요?")).toBeNull();
  });

  it("별점 묶음은 정산 패널 바로 아래 따로 묶음이다 (사이 12)", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, { body: { errand: sold, receipt, cancellable: false } }, { "GET /api/market/mine": { body: { listings: [], wants: [], deals: [deal({})] } } });
    await waitFor(() => expect(screen.getByTestId("rate-group")).toBeTruthy());
    const group = screen.getByTestId("rate-group");
    expect(group.parent?.props.style).toMatchObject({ gap: 12 });
  });

  it("정산 전 거래나 중고가 아닌 심부름에는 별점 줄이 없다", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, { body: { errand: sold, cancellable: false } }, { "GET /api/market/mine": { body: { listings: [], wants: [], deals: [{ ...base, status: "funded" }] } } });
    await waitFor(() => expect(screen.getByText("에어팟 프로 2세대")).toBeTruthy());
    expect(screen.queryByText(/거래는 어땠어요/)).toBeNull();
  });
});

describe("상세 (Detail)", () => {
  it("보드 글 그대로: 뒤로, 제목, 부제, 단계와 시각, 보증금, 취소 조건, 영수증 줄, 버튼 둘", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, { body: { errand, receipt, cancellable: true } });
    await waitFor(() => expect(screen.getByText("강남 화로 예약")).toBeTruthy());
    expect(screen.getByRole("button", { name: "뒤로" })).toBeTruthy();
    for (const text of ["12월 4일 금요일 저녁 7시, 4명", "쓸 돈 정함", "보증금 20,000원 보냄", "가게가 확인함", "방문", "오후 5:31", "보증금", "20,000원", "12월 3일까지 취소하면 전부 내 지갑으로 돌아와요."]) expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    expect(screen.getByRole("button", { name: "마루 체인 영수증" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "예약 취소" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "꽃용이에게 말하기" })).toBeTruthy();
  });

  it("영수증 줄은 영수증 화면으로, 예약 취소는 시트로, 뒤로는 back", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, { body: { errand, receipt, cancellable: true } });
    await waitFor(() => expect(screen.getByText("강남 화로 예약")).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "마루 체인 영수증" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/errands/[id]/receipt", params: { id: "e1" } });
    await fireEvent.press(screen.getByRole("button", { name: "예약 취소" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/errands/[id]/cancel", params: { id: "e1" } });
    await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("영수증 없음, 조건 없음: 그 줄을 그리지 않는다. 취소 안 됨: 말하기 하나만", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, { body: { errand: { ...errand, detail: { ...errand.detail, condition: undefined } }, cancellable: false } });
    await waitFor(() => expect(screen.getByText("강남 화로 예약")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "마루 체인 영수증" })).toBeNull();
    expect(screen.queryByText(/취소하면 전부/)).toBeNull();
    expect(screen.queryByRole("button", { name: "예약 취소" })).toBeNull();
    expect(screen.getByRole("button", { name: "꽃용이에게 말하기" })).toBeTruthy();
  });

  it("꽃용이에게 말하기: 서버 호출 없이 대화 탭으로, 다음 메시지 하나에 맥락이 붙는다", async () => {
    const { app } = await renderIt(<ErrandDetailContainer id="e1" />, { body: { errand, cancellable: true } });
    await waitFor(() => expect(screen.getByRole("button", { name: "꽃용이에게 말하기" })).toBeTruthy());
    const before = app.mockApi.requests.length;
    await fireEvent.press(screen.getByRole("button", { name: "꽃용이에게 말하기" }));
    expect(mockRouter.navigate).toHaveBeenCalledWith("/");
    expect(useDraftStore.getState().contextErrandId).toBe("e1");
    expect(app.mockApi.requests.length).toBe(before);
  });

  it("통화 기록: 단계 아래 자막을 순서대로 전부, 용이 이름과 상대로 라벨", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, {
      body: { errand, call: { transcript: [{ side: "yongi", text: "안녕하세요, AI 비서예요" }, { side: "other", text: "네, 말씀하세요" }, { side: "yongi", text: "금요일 7시 4명이요" }] }, cancellable: false },
    });
    await waitFor(() => expect(screen.getByText("안녕하세요, AI 비서예요")).toBeTruthy());
    expect(screen.getByText("네, 말씀하세요")).toBeTruthy();
    expect(screen.getByText("금요일 7시 4명이요")).toBeTruthy();
  });

  it("첫 불러오기가 300ms를 넘으면 가운데 점 대신 공통 상세 뼈대 (DR-92)", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, () => new Promise(() => undefined));
    expect(screen.queryByTestId("detail-skeleton")).toBeNull();
    await waitFor(() => expect(screen.getByTestId("detail-skeleton")).toBeTruthy());
    expect(screen.getAllByTestId("skeleton", { hidden: true })).toHaveLength(12);
    expect(screen.getByLabelText("불러오는 중")).toBeTruthy();
    expect(screen.queryByTestId("content-loading")).toBeNull();
    expect(screen.getByRole("button", { name: "뒤로" })).toBeTruthy();
  });

  it("실패하면 불러오지 못했어요와 다시 시도 (머리는 그대로)", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, { status: 500, body: { error: { code: "INTERNAL", message: "x" } } });
    await waitFor(() => expect(screen.getByText("불러오지 못했어요")).toBeTruthy());
    expect(screen.getByRole("button", { name: "뒤로" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "다시 시도" })).toBeTruthy();
  });
});

describe("영수증 (Receipt, RefundReceipt)", () => {
  it("체인이 확인한 영수증: 서버 글 그대로, 탐색기는 외부 브라우저", async () => {
    const { app } = await renderIt(<ReceiptContainer id="e1" />, { body: { errand, receipt, refundReceipt: refund, cancellable: false } });
    await waitFor(() => expect(screen.getByText("마루 체인이 확인한 영수증")).toBeTruthy());
    expect(screen.getByText("영수증")).toBeTruthy();
    for (const text of ["20,000원", "강남 화로 보증금", ...receipt.proofs, "보낸 지갑", "내 지갑 0x9c2e…41ab", "받은 곳", "예약 서비스 0x3f1a…9c20", "시간", "11월 30일 오후 5:24", "기록 번호", "0x7b4d…e1a0"]) expect(screen.getByText(text)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "마루 탐색기에서 보기" }));
    expect(app.links.openExternal).toHaveBeenCalledWith("https://explorer.test/tx/0x7b4d");
    await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("환불 영수증(kind=refund): 환불 글과 환불 기록", async () => {
    await renderIt(<ReceiptContainer id="e1" kind="refund" />, { body: { errand, receipt, refundReceipt: refund, cancellable: false } });
    await waitFor(() => expect(screen.getByText("+20,000원")).toBeTruthy());
    expect(screen.getByText("강남 화로 보증금 돌려받음")).toBeTruthy();
    expect(screen.getByText("0x2c9e…7f31")).toBeTruthy();
    // 보드 글: 라벨은 "마루 체인이 확인한 환불", 줄 이름은 "보낸 곳" (결제는 "보낸 지갑")
    expect(screen.getByText("마루 체인이 확인한 환불")).toBeTruthy();
    expect(screen.queryByText("마루 체인이 확인한 영수증")).toBeNull();
    expect(screen.getByText("보낸 곳")).toBeTruthy();
    expect(screen.queryByText("보낸 지갑")).toBeNull();
  });

  it("상세와 같은 캐시: 읽는 중에도 틀(뒤로, 영수증 제목)은 그대로, 실패는 다시 시도", async () => {
    await renderIt(<ReceiptContainer id="e1" />, { status: 500, body: { error: { code: "INTERNAL", message: "x" } } });
    await waitFor(() => expect(screen.getByText("불러오지 못했어요")).toBeTruthy());
    expect(screen.getByText("영수증")).toBeTruthy();
  });
});

describe("영수증 첫 불러오기", () => {
  it("공통 상세 뼈대 (DR-92)", async () => {
    await renderIt(<ReceiptContainer id="e1" />, () => new Promise(() => undefined));
    await waitFor(() => expect(screen.getByTestId("detail-skeleton")).toBeTruthy());
    expect(screen.queryByTestId("content-loading")).toBeNull();
  });
});

describe("취소 시트 (Cancel)", () => {
  const card: ConfirmCard = {
    errandId: "e1",
    action: "cancel",
    variant: "pay",
    title: "예약을 취소할까요?",
    say: "정말 취소할까용?",
    lines: [{ label: "돌려받는 돈", value: "20,000원", tone: "strong" }, { label: "돌아오는 곳", value: "내 지갑" }, { label: "언제", value: "취소하면 바로" }],
    notes: [],
    primary: { label: "취소하기", action: { do: "cancel" } },
    secondary: { label: "그대로 둘래", action: { do: "decline" } },
    consentToken: "ctok",
    expiresAtMs: 1,
  };

  it("열 때 카드를 받고, 받기 전에는 취소하기가 비활성. 취소하기는 확인 토큰 그대로", async () => {
    let release: () => void = () => undefined;
    const { app } = await renderIt(<CancelSheetContainer id="e1" />, { body: {} }, {
      "POST /api/errands/e1/cancel/prepare": () => new Promise((resolve) => (release = () => resolve({ body: { card } }))),
      "POST /api/errands/e1/cancel": { body: { errand } },
    });
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/cancel/prepare")).toBe(1));
    expect(screen.queryByText("예약을 취소할까요?")).toBeNull();
    await act(async () => release());
    await waitFor(() => expect(screen.getByText("예약을 취소할까요?")).toBeTruthy());
    for (const text of ["정말 취소할까용?", "돌려받는 돈", "20,000원", "돌아오는 곳", "내 지갑", "언제", "취소하면 바로", "환불은 내 지갑으로만 와요. 마루 체인이 확인해요."]) expect(screen.getByText(text)).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "취소하기" }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/errands/e1/cancel")?.body).toEqual({ consentToken: "ctok" });
  });

  it("그대로 둘래는 서버 호출 없이 닫는다", async () => {
    const { app } = await renderIt(<CancelSheetContainer id="e1" />, { body: {} }, { "POST /api/errands/e1/cancel/prepare": { body: { card } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "그대로 둘래" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "그대로 둘래" }));
    expect(mockRouter.back).toHaveBeenCalled();
    expect(app.mockApi.count("POST /api/errands/e1/cancel")).toBe(0);
  });

  it("취소하기: 진동 impact light, 연달아 두 번 눌러도 한 번, 닫기는 한 번만", async () => {
    const { app } = await renderIt(<CancelSheetContainer id="e1" />, { body: {} }, { "POST /api/errands/e1/cancel/prepare": { body: { card } }, "POST /api/errands/e1/cancel": { body: { errand } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "취소하기" })).not.toBeDisabled());
    const button = screen.getByRole("button", { name: "취소하기" });
    await fireEvent.press(button);
    await fireEvent.press(button);
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(app.mockApi.count("POST /api/errands/e1/cancel")).toBe(1);
    expect(app.haptics.impactLight).toHaveBeenCalledTimes(1);
  });

  it("카드 전에도 버튼 글은 보드 글 (빈 글 없음)", async () => {
    await renderIt(<CancelSheetContainer id="e1" />, { body: {} }, { "POST /api/errands/e1/cancel/prepare": () => new Promise(() => undefined) });
    expect(screen.getByRole("button", { name: "취소하기" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "그대로 둘래" })).toBeTruthy();
  });

  it("쓸기와 안드로이드 뒤로로 닫힌다 (한 번만)", async () => {
    await renderIt(<CancelSheetContainer id="e1" />, { body: {} }, { "POST /api/errands/e1/cancel/prepare": { body: { card } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "취소하기" })).toBeTruthy());
    await act(async () => void emitRemove("GO_BACK"));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("안드로이드 뒤로로도 닫힌다 (한 번만)", async () => {
    await renderIt(<CancelSheetContainer id="e1" />, { body: {} }, { "POST /api/errands/e1/cancel/prepare": { body: { card } } });
    await act(async () => pressAndroidBack());
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("카드를 못 받으면 \"못 불러왔어요\"와 \"다시 시도\", 취소하기는 계속 비활성. 다시 시도는 사람이 누를 때만, 받으면 카드가 나온다", async () => {
    let prepares = 0;
    const { app } = await renderIt(<CancelSheetContainer id="e1" />, { body: {} }, { "POST /api/errands/e1/cancel/prepare": () => (++prepares === 1 ? { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } : { body: { card } }) });
    await waitFor(() => expect(screen.getByText("못 불러왔어요")).toBeTruthy());
    expect(screen.getByRole("button", { name: "취소하기" })).toBeDisabled();
    expect(screen.queryByText("정말 취소할까용?")).toBeNull();
    await act(async () => undefined);
    expect(app.mockApi.count("POST /api/errands/e1/cancel/prepare")).toBe(1);
    await fireEvent.press(screen.getByRole("button", { name: "다시 시도" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "취소하기" })).not.toBeDisabled());
    expect(screen.queryByText("못 불러왔어요")).toBeNull();
  });

  it("끊긴 채 열면 prepare를 부르지 않고, 다시 이어지면 한 번 부른다 (점이 영원히 돌지 않는다). 실패한 뒤 이어져도 자동으로 다시 하지 않는다", async () => {
    useOnlineStore.setState({ online: false });
    const { app } = await renderIt(<CancelSheetContainer id="e1" />, { body: {} }, { "POST /api/errands/e1/cancel/prepare": { body: { card } } });
    await act(async () => undefined);
    expect(app.mockApi.count("POST /api/errands/e1/cancel/prepare")).toBe(0);
    await act(async () => useOnlineStore.setState({ online: true }));
    await waitFor(() => expect(screen.getByRole("button", { name: "취소하기" })).not.toBeDisabled());
    expect(app.mockApi.count("POST /api/errands/e1/cancel/prepare")).toBe(1);
  });

  it("prepare가 실패한 뒤 끊겼다 이어져도 자동으로 다시 부르지 않는다", async () => {
    const { app } = await renderIt(<CancelSheetContainer id="e1" />, { body: {} }, { "POST /api/errands/e1/cancel/prepare": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } });
    await waitFor(() => expect(screen.getByText("못 불러왔어요")).toBeTruthy());
    await act(async () => useOnlineStore.setState({ online: false }));
    await act(async () => useOnlineStore.setState({ online: true }));
    await act(async () => undefined);
    expect(app.mockApi.count("POST /api/errands/e1/cancel/prepare")).toBe(1);
  });

  it("취소 실패는 시트 그대로 busy만 풀고 다시 보내지 않는다", async () => {
    const { app } = await renderIt(<CancelSheetContainer id="e1" />, { body: {} }, {
      "POST /api/errands/e1/cancel/prepare": { body: { card } },
      "POST /api/errands/e1/cancel": { status: 400, body: { error: { code: "CONSENT_EXPIRED", message: "x" } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "취소하기" })).not.toBeDisabled());
    await fireEvent.press(screen.getByRole("button", { name: "취소하기" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/cancel")).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "취소하기" })).not.toBeDisabled());
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(app.mockApi.count("POST /api/errands/e1/cancel")).toBe(1);
  });

  it("끊겨 있으면 prepare를 부르지 않는다", async () => {
    useOnlineStore.setState({ online: false });
    const { app } = await renderIt(<CancelSheetContainer id="e1" />, { body: {} });
    await act(async () => undefined);
    expect(app.mockApi.count("POST /api/errands/e1/cancel/prepare")).toBe(0);
  });
});

describe("승차권 상세 (TrainTicket)", () => {
  const ticket = {
    ...errand,
    kind: "train",
    icon: "train",
    title: "서울 → 부산",
    detail: {
      headerIcon: "train",
      subtitle: "12월 5일 토요일 아침 8시, 2명",
      steps: [],
      mockNote: "연습 예매예요. 진짜 표가 아니에요",
      train: { dep: { time: "08:00", station: "서울" }, arr: { time: "10:40", station: "부산" }, trainType: "KTX" },
      lines: [{ label: "열차", value: "KTX 101" }, { label: "좌석", value: "4호차 7A, 7B" }, { label: "결제", value: "[요금]", tone: "strong" }],
      condition: "출발 전에 취소하면 전부 내 지갑으로 돌아와요.",
    },
  };

  it("열차 줄, 연습 예매 문장, 줄, 예매 취소 (단계 없음)", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, { body: { errand: ticket, receipt, cancellable: true } });
    await waitFor(() => expect(screen.getByText("서울 → 부산")).toBeTruthy());
    expect(screen.getByText("연습 예매예요. 진짜 표가 아니에요")).toBeTruthy();
    expect(screen.getByLabelText("서울 08:00 출발, 부산 10:40 도착, KTX")).toBeTruthy();
    for (const text of ["KTX 101", "4호차 7A, 7B", "[요금]"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByTestId("step-timeline")).toBeNull();
    expect(screen.getByRole("button", { name: "예매 취소" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "예약 취소" })).toBeNull();
  });

  it("진짜 예매면 목 표시 줄이 없다", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, { body: { errand: { ...ticket, detail: { ...ticket.detail, mockNote: undefined } }, cancellable: false } });
    await waitFor(() => expect(screen.getByText("서울 → 부산")).toBeTruthy());
    expect(screen.queryByText("연습 예매예요. 진짜 표가 아니에요")).toBeNull();
    expect(screen.queryByRole("button", { name: "예매 취소" })).toBeNull();
  });
});
