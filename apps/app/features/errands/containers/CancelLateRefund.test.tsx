import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ConfirmCard } from "@yongi/shared";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { ME } from "../../../testing/chat";
import type { MockHandler } from "../../../testing/mock-api";
import { mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { CancelSheetContainer } from "./CancelSheetContainer";
import { ErrandDetailContainer } from "./ErrandDetailContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
});

async function renderIt(ui: React.ReactElement, handlers: Record<string, MockHandler>) {
  const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, ...handlers } });
  const view = await renderWithApp(ui, app, { me: ME });
  return { app, ...view };
}

describe("늦은 취소 시트 (CancelLate, DR-41)", () => {
  const late: ConfirmCard = {
    errandId: "e1",
    action: "cancel",
    variant: "pay",
    noRefund: true,
    title: "지금 취소하면",
    say: "취소 기한이 지나서 보증금 20,000원은 돌려받지 못해요.",
    lines: [{ label: "못 돌려받는 돈", value: "20,000원" }],
    notes: [],
    primary: { label: "그래도 취소", action: { do: "cancel" } },
    secondary: { label: "그대로 둘래", action: { do: "dismiss" } },
    consentToken: "late-tok",
    expiresAtMs: 1,
  };
  const errand = { id: "e1", kind: "reservation", status: "cancelled", icon: "reserve", title: "강남 화로 예약", sub: "x", statusTag: { label: "취소됨", tone: "muted" }, struck: true, dayLabel: "오늘" };

  it("서버 글 그대로: 제목, 설명, 못 돌려받는 돈 줄, 두 버튼. 용이 칩과 환불 방패 글은 없다", async () => {
    await renderIt(<CancelSheetContainer id="e1" />, { "POST /api/errands/e1/cancel/prepare": { body: { card: late } } });
    await waitFor(() => expect(screen.getByText("지금 취소하면")).toBeTruthy());
    for (const text of ["취소 기한이 지나서 보증금 20,000원은 돌려받지 못해요.", "못 돌려받는 돈", "20,000원"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole("button", { name: "그래도 취소" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "그대로 둘래" })).toBeTruthy();
    expect(screen.queryByText("환불은 내 지갑으로만 와요. 마루 체인이 확인해요.")).toBeNull();
    expect(screen.queryByText("정말 취소할까용?")).toBeNull();
    expect(screen.queryByText("돌려받는 돈")).toBeNull();
  });

  it("그래도 취소는 같은 취소 길로 서버가 준 확인 토큰 그대로 간다 (금액은 앱이 보내지 않는다)", async () => {
    const { app } = await renderIt(<CancelSheetContainer id="e1" />, { "POST /api/errands/e1/cancel/prepare": { body: { card: late } }, "POST /api/errands/e1/cancel": { body: { errand } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "그래도 취소" })).not.toBeDisabled());
    await fireEvent.press(screen.getByRole("button", { name: "그래도 취소" }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    const sent = app.mockApi.requests.filter((r) => r.key === "POST /api/errands/e1/cancel");
    expect(sent).toHaveLength(1);
    expect(sent[0]?.body).toEqual({ consentToken: "late-tok" });
  });

  it("그대로 둘래는 서버 호출 없이 닫는다", async () => {
    const { app } = await renderIt(<CancelSheetContainer id="e1" />, { "POST /api/errands/e1/cancel/prepare": { body: { card: late } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "그대로 둘래" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "그대로 둘래" }));
    expect(mockRouter.back).toHaveBeenCalled();
    expect(app.mockApi.count("POST /api/errands/e1/cancel")).toBe(0);
  });

  it("카드를 받기 전과 끊김에서는 그래도 취소가 눌리지 않는다", async () => {
    useOnlineStore.setState({ online: false });
    const { app } = await renderIt(<CancelSheetContainer id="e1" />, { "POST /api/errands/e1/cancel/prepare": { body: { card: late } } });
    expect(app.mockApi.count("POST /api/errands/e1/cancel/prepare")).toBe(0); // 끊겼으면 prepare도 부르지 않는다
    expect(screen.queryByText("지금 취소하면")).toBeNull();
  });
});

describe("환불된 상세 (DetailRefund, DR-49)", () => {
  const receipt = { kind: "pay", amount: "20,000원", title: "강남 화로 보증금", proofs: ["a"], fromText: "내 지갑", toText: "예약 서비스", atText: "12월 1일", txHashShort: "0x1", explorerUrl: "https://x" } as const;
  const refund = { ...receipt, kind: "refund", amount: "+20,000원", title: "보증금 돌려받음" } as const;
  const errand = {
    id: "e1",
    kind: "reservation",
    status: "cancelled",
    icon: "reserve",
    title: "강남 화로 예약",
    sub: "x",
    amount: "20,000원",
    statusTag: { label: "취소됨", tone: "muted" },
    amountTag: { label: "환불됨", tone: "muted" },
    struck: false,
    dayLabel: "오늘",
    detail: {
      headerIcon: "reserve",
      subtitle: "12월 4일 금요일 저녁 7시, 4명",
      steps: [
        { label: "보증금 20,000원 보냄", at: "오후 5:24", state: "done" },
        { label: "예약 취소함", at: "12월 2일 오전 9:10", state: "done" },
        { label: "보증금 20,000원 돌아옴", at: "12월 2일 오전 9:12", state: "now" },
      ],
      lines: [{ label: "보증금", value: "20,000원", tone: "strong" }],
      refund: { label: "돌려받음", value: "20,000원" },
    },
  } as const;

  it("영수증 줄 둘: 결제 영수증이 먼저, 환불 영수증이 다음. 돌려받음 줄도 있다", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, { "GET /api/errands/e1": { body: { errand, receipt, refundReceipt: refund, cancellable: false } } });
    await waitFor(() => expect(screen.getByText("돌려받음")).toBeTruthy());
    expect(screen.getByText("보증금 20,000원 돌아옴")).toBeTruthy();
    const names = screen.getAllByRole("button").map((b) => b.props.accessibilityLabel as string).filter((l) => l === "결제 영수증" || l === "환불 영수증");
    expect(names).toEqual(["결제 영수증", "환불 영수증"]);
    expect(screen.queryByRole("button", { name: "마루 체인 영수증" })).toBeNull();
    expect(screen.queryByRole("button", { name: "예약 취소" })).toBeNull();
    expect(screen.getByRole("button", { name: "꽃용이에게 말하기" })).toBeTruthy();
  });

  it("각 줄은 영수증 화면으로 (환불은 kind=refund)", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, { "GET /api/errands/e1": { body: { errand, receipt, refundReceipt: refund, cancellable: false } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "환불 영수증" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "결제 영수증" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/errands/[id]/receipt", params: { id: "e1" } });
    await fireEvent.press(screen.getByRole("button", { name: "환불 영수증" }));
    expect(mockRouter.push).toHaveBeenLastCalledWith({ pathname: "/errands/[id]/receipt", params: { id: "e1", kind: "refund" } });
  });

  it("환불 영수증만 있으면 그 줄만", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, { "GET /api/errands/e1": { body: { errand, refundReceipt: refund, cancellable: false } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "환불 영수증" })).toBeTruthy());
    expect(screen.queryByRole("button", { name: "결제 영수증" })).toBeNull();
  });

  it("환불되지 않은 상세는 그대로 마루 체인 영수증 한 줄", async () => {
    await renderIt(<ErrandDetailContainer id="e1" />, { "GET /api/errands/e1": { body: { errand: { ...errand, detail: { ...errand.detail, refund: undefined } }, receipt, cancellable: true } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "마루 체인 영수증" })).toBeTruthy());
    expect(screen.queryByText("돌려받음")).toBeNull();
    expect(screen.queryByRole("button", { name: "환불 영수증" })).toBeNull();
  });
});
