import { AccessibilityInfo } from "react-native";
import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { WalletView } from "@yongi/shared";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { ME } from "../../../testing/chat";
import type { MockHandler } from "../../../testing/mock-api";
import { mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { TopUpContainer } from "./TopUpContainer";
import { WalletContainer } from "./WalletContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

const ADDRESS = "0x9c2e" + "0".repeat(32) + "41ab";
const view: WalletView = {
  balance: "54000" + "0".repeat(18),
  balanceText: "54,000원",
  address: ADDRESS as WalletView["address"],
  addressShort: "0x9c2e…41ab",
  recent: [
    { title: "강남 화로 보증금", at: "오늘 오후 5:24", amount: "-20,000원", direction: "out" },
    { title: "채우기", at: "오늘 오후 5:10", amount: "+50,000원", direction: "in" },
  ],
  faucet: { amountText: "50,000원", afterText: "104,000원" },
};

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
});

async function renderIt(ui: React.ReactElement, wallet: MockHandler, extra: Record<string, MockHandler> = {}) {
  const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, "GET /api/wallet": wallet, ...extra } });
  const rendered = await renderWithApp(ui, app, { me: ME });
  return { app, ...rendered };
}

describe("지갑 (Wallet, WalletEmpty)", () => {
  it("잔액, 짧은 주소, 최근 돈 흐름, 방패 글이 서버 글 그대로", async () => {
    await renderIt(<WalletContainer />, { body: view });
    await waitFor(() => expect(screen.getByText("54,000원")).toBeTruthy());
    expect(screen.getByText("0x9c2e…41ab", { includeHiddenElements: true })).toBeTruthy();
    for (const text of ["지갑", "내 파우치 지갑", "최근", "강남 화로 보증금", "오늘 오후 5:24", "-20,000원", "채우기", "+50,000원", "돈은 내 지갑에만 있어요. 꽃용이는 내가 정한 만큼 안에서, 매번 물어보고 써요."]) expect(screen.getAllByText(text).length).toBeGreaterThan(0);
    expect(screen.queryByText("아직 오간 돈이 없어요")).toBeNull();
  });

  it("첫 불러오기가 300ms를 넘으면 공통 상세 뼈대 (DR-92), 점은 없다", async () => {
    await renderIt(<WalletContainer />, () => new Promise(() => undefined));
    await waitFor(() => expect(screen.getByTestId("detail-skeleton")).toBeTruthy());
    expect(screen.queryByTestId("content-loading")).toBeNull();
    expect(screen.getByRole("button", { name: "뒤로" })).toBeTruthy();
  });

  it("채우기는 me/topup으로, 뒤로는 back", async () => {
    await renderIt(<WalletContainer />, { body: view });
    await waitFor(() => expect(screen.getByRole("button", { name: "채우기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "채우기" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/me/topup");
    await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it("주소 복사: 전체 주소를 클립보드에, 알약 글이 2초 복사했어요, 다시 누르면 2초를 새로 센다", async () => {
    jest.useFakeTimers();
    try {
      const { app } = await renderIt(<WalletContainer />, { body: view });
      await act(async () => jest.advanceTimersByTimeAsync(0));
      await waitFor(() => expect(screen.getByRole("button", { name: "주소 복사" })).toBeTruthy());
      await fireEvent.press(screen.getByRole("button", { name: "주소 복사" }));
      expect(app.clipboard.copy).toHaveBeenCalledWith(ADDRESS);
      expect(app.haptics.selection).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: "복사했어요" })).toBeTruthy();
      await act(async () => jest.advanceTimersByTimeAsync(1500));
      await fireEvent.press(screen.getByRole("button", { name: "복사했어요" }));
      expect(app.clipboard.copy).toHaveBeenCalledTimes(2);
      await act(async () => jest.advanceTimersByTimeAsync(1500));
      expect(screen.getByRole("button", { name: "복사했어요" })).toBeTruthy();
      await act(async () => jest.advanceTimersByTimeAsync(600));
      expect(screen.getByRole("button", { name: "주소 복사" })).toBeTruthy();
    } finally {
      jest.useRealTimers();
    }
  });

  it("최근이 없으면 빈 글 한 줄 (WalletEmpty)", async () => {
    await renderIt(<WalletContainer />, { body: { ...view, balanceText: "0원", recent: [] } });
    await waitFor(() => expect(screen.getByText("아직 오간 돈이 없어요")).toBeTruthy());
    expect(screen.getByText("0원")).toBeTruthy();
    expect(screen.getByText("최근")).toBeTruthy();
  });

  it("읽기 실패는 불러오지 못했어요와 다시 시도 (머리는 그대로)", async () => {
    await renderIt(<WalletContainer />, { status: 500, body: { error: { code: "INTERNAL", message: "x" } } });
    await waitFor(() => expect(screen.getByText("불러오지 못했어요")).toBeTruthy());
    expect(screen.getByText("지갑")).toBeTruthy();
  });
});

describe("테스트 돈 받기 (TopUp)", () => {
  it("서버 미리 보기 글 그대로: 금액, 받는 곳, 받은 뒤, 버튼 글", async () => {
    await renderIt(<TopUpContainer />, { body: view });
    await waitFor(() => expect(screen.getByText("테스트 돈 받기")).toBeTruthy());
    for (const text of ["지금은 테스트넷이라 정해진 금액만 받을 수 있어요.", "받는 곳", "내 지갑", "받은 뒤", "104,000원"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole("button", { name: "50,000원 받기" })).toBeTruthy();
  });

  it("받기: faucet을 한 번 부르고 지갑을 다시 읽는다 (화면은 그대로, 두 번 눌러도 한 번)", async () => {
    let release: () => void = () => undefined;
    const { app } = await renderIt(<TopUpContainer />, { body: view }, { "POST /api/wallet/faucet": () => new Promise((resolve) => (release = () => resolve({ body: { txHash: "0x" + "ab".repeat(32) } }))) });
    await waitFor(() => expect(screen.getByRole("button", { name: "50,000원 받기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "50,000원 받기" }));
    await fireEvent.press(screen.getByRole("button", { name: "50,000원 받기" }));
    expect(app.mockApi.count("POST /api/wallet/faucet")).toBe(1);
    app.mockApi.on("GET /api/wallet", { body: { ...view, balanceText: "104,000원", faucet: { amountText: "50,000원", afterText: "154,000원" } } });
    await act(async () => release());
    await waitFor(() => expect(screen.getByText("154,000원")).toBeTruthy());
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("받기 실패는 busy만 풀고 그대로, 다시 보내지 않는다", async () => {
    const { app } = await renderIt(<TopUpContainer />, { body: view }, { "POST /api/wallet/faucet": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "50,000원 받기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "50,000원 받기" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/wallet/faucet")).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "50,000원 받기" })).not.toBeDisabled());
    expect(app.mockApi.count("POST /api/wallet/faucet")).toBe(1);
  });

  it("끊김이면 받기 비활성. 미리 보기가 없으면(테스트넷 아님) 받기 칸이 없다", async () => {
    useOnlineStore.setState({ online: false });
    await renderIt(<TopUpContainer />, { body: view });
    await waitFor(() => expect(screen.getByRole("button", { name: "50,000원 받기" })).toBeDisabled());
  });

  it("미리 보기(faucet)가 없으면 TopUpEmpty: 안내, 전체 주소, 큰 버튼 하나만 읽히고 둘 다 주소를 복사한다 (DR-69)", async () => {
    const { faucet: _faucet, ...mainnet } = view;
    const { app } = await renderIt(<TopUpContainer />, { body: mainnet });
    await waitFor(() => expect(screen.getByText(ADDRESS)).toBeTruthy());
    for (const text of ["지금은 테스트 돈을\n받을 수 없어요", "내 지갑 주소"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.queryByText("테스트 돈 받기")).toBeNull();
    expect(screen.queryByText(/알려 주세요/)).toBeNull();
    // 작은 복사 아이콘은 화면 읽기에서 숨긴다: 읽히는 버튼은 큰 버튼 하나 ("주소 복사하기")
    expect(screen.getAllByRole("button", { name: "주소 복사하기" })).toHaveLength(1);
    const small = screen.getByTestId("topup-copy-icon", { includeHiddenElements: true });
    expect(small.props.accessibilityElementsHidden).toBe(true);
    await fireEvent.press(screen.getByRole("button", { name: "주소 복사하기" }));
    await fireEvent.press(small);
    expect(app.clipboard.copy).toHaveBeenCalledTimes(2);
    expect(app.clipboard.copy).toHaveBeenCalledWith(ADDRESS);
  });

  it("TopUpEmpty 복사: 1.5초 동안 큰 버튼이 체크 + 복사했어요, 그 뒤 원래 글. 읽어 주기는 한 번, 진동은 그대로 (DR-69)", async () => {
    jest.useFakeTimers();
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    try {
      const { faucet: _faucet, ...mainnet } = view;
      const { app } = await renderIt(<TopUpContainer />, { body: mainnet });
      await act(async () => jest.advanceTimersByTimeAsync(0));
      await waitFor(() => expect(screen.getByRole("button", { name: "주소 복사하기" })).toBeTruthy());
      announce.mockClear();
      await fireEvent.press(screen.getByRole("button", { name: "주소 복사하기" }));
      expect(app.clipboard.copy).toHaveBeenCalledWith(ADDRESS);
      expect(app.haptics.selection).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: "복사했어요" })).toBeTruthy();
      expect(screen.getByTestId("icon-check", { includeHiddenElements: true })).toBeTruthy();
      const spoken = () => announce.mock.calls.filter(([text]) => text === "복사했어요").length;
      expect(spoken()).toBe(1);
      await act(async () => jest.advanceTimersByTimeAsync(1400));
      expect(screen.getByRole("button", { name: "복사했어요" })).toBeTruthy();
      await act(async () => jest.advanceTimersByTimeAsync(200));
      expect(screen.getByRole("button", { name: "주소 복사하기" })).toBeTruthy();
      expect(spoken()).toBe(1);
    } finally {
      announce.mockRestore();
      jest.useRealTimers();
    }
  });

  it("받기를 눌렀더니 SERVICE_UNAVAILABLE이면 TopUpEmpty로 바뀐다 (다시 보내지 않는다)", async () => {
    const { app } = await renderIt(<TopUpContainer />, { body: view }, { "POST /api/wallet/faucet": { status: 503, body: { error: { code: "SERVICE_UNAVAILABLE", message: "x" } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "50,000원 받기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "50,000원 받기" }));
    await waitFor(() => expect(screen.getByText("내 지갑 주소")).toBeTruthy());
    expect(app.mockApi.count("POST /api/wallet/faucet")).toBe(1);
  });
});

describe("지갑 새로고침", () => {
  it("머리 오른쪽 새로고침 버튼이 잔액과 최근을 다시 읽는다", async () => {
    const { app } = await renderIt(<WalletContainer />, { body: view });
    await waitFor(() => expect(screen.getByText("54,000원")).toBeTruthy());
    app.mockApi.on("GET /api/wallet", { body: { ...view, balanceText: "99,000원" } });
    await fireEvent.press(screen.getByRole("button", { name: "새로고침" }));
    await waitFor(() => expect(screen.getByText("99,000원")).toBeTruthy());
  });
});
