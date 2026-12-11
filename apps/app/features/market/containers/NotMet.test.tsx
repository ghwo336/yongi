import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { ME } from "../../../testing/chat";
import type { MockHandler } from "../../../testing/mock-api";
import { mockRouter, resetRouter } from "../../../testing/router";
import { dealKey } from "../hooks/use-market";
import { useOnlineStore } from "../../net/use-online";
import { NotMetSheetContainer } from "./NotMetSheetContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
});

const PRICE = "85000" + "0".repeat(18); // 85,000원 (aokrw 10진 문자열)
const listing = { id: "l1", errandId: "e1", title: "에어팟 프로 2세대", body: "b", photos: [], priceShown: PRICE, area: "합정", slots: [], status: "matched" };
const deal = (patch: Record<string, unknown> = {}) => ({ id: "d1", role: "seller", status: "funded", listing, peerRef: "pr9", errandId: "e1", price: PRICE, rescheduleCount: 0, peer: { yongiName: "별용이", species: "star", reputation: { deals: 3, stars: 4.7, noShows: 0, verified: true } }, lines: [], ...patch });

type Sent = { choice?: string; round?: number; key: string };
async function renderIt(extra: Record<string, MockHandler> = {}, dealPatch: Record<string, unknown> = {}) {
  const sent: Sent[] = [];
  const app = createTestApp({
    handlers: {
      "GET /api/me": { body: ME },
      "GET /api/market/deals/d1": { body: deal(dealPatch) },
      "POST /api/market/deals/d1/not-met": ({ body, headers }) => {
        const b = body as { choice?: string; round?: number };
        sent.push({ ...b, key: headers["Idempotency-Key"] ?? "" });
        // 다시 잡기는 기다림 표시(횟수 그대로), 거래 접기는 refunded
        return { body: deal({ status: b.choice === "cancel" ? "refunded" : "funded", rescheduleCount: b.round ?? 0 }) };
      },
      ...extra,
    },
  });
  const view = await renderWithApp(<NotMetSheetContainer id="d1" />, app, { me: ME });
  return { app, sent, ...view };
}

const RESCHEDULE = "다시 잡기, 꽃용이가 별용이와 새 날을 맞춰요. 돈은 그대로 맡겨 둬요";
const FOLD = "거래 접기, 별용이에게 85,000원을 모두 돌려줘요";

describe("판매자 못 만났어 시트 (Y-40, DR-107)", () => {
  it("보드 글: 제목, 본문, ActionRow 둘(reserve, repeat), 48시간 안내", async () => {
    await renderIt();
    await waitFor(() => expect(screen.getByText("별용이와 못 만났나요?")).toBeTruthy());
    expect(screen.getByText("맡겨 둔 85,000원은 아직 그대로예요.")).toBeTruthy();
    expect(screen.getByRole("button", { name: RESCHEDULE })).toBeTruthy();
    expect(screen.getByRole("button", { name: FOLD })).toBeTruthy();
    expect(screen.getByText("48시간 안에 새 날이 안 잡히면 거래를 접고 돌려줘요.")).toBeTruthy();
    expect(screen.getByTestId("icon-reserve", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId("icon-repeat", { includeHiddenElements: true })).toBeTruthy();
  });

  it("다시 잡기는 reschedule을 한 번 (round = 본 횟수), 성공하면 닫는다", async () => {
    const { sent } = await renderIt({}, { rescheduleCount: 1 });
    await waitFor(() => expect(screen.getByRole("button", { name: RESCHEDULE })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: RESCHEDULE }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ choice: "reschedule", round: 1 });
    expect(sent[0]?.key).not.toBe("");
  });

  it("거래 접기는 바로 보내지 않고 확인 모양(Cancel 시트 꼴)으로: 제목, 본문, danger 돌려줘, 안 할래요", async () => {
    const { sent } = await renderIt();
    await waitFor(() => expect(screen.getByRole("button", { name: FOLD })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: FOLD }));
    await waitFor(() => expect(screen.getByText("85,000원을 별용이에게 모두 돌려줄까요?")).toBeTruthy());
    expect(screen.getByText("거래를 접고 맡겨 둔 돈을 돌려줘요. 되돌릴 수 없어요.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "돌려줘" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "안 할래요" })).toBeTruthy();
    expect(sent).toHaveLength(0);
  });

  it("돌려줘를 누르면 cancel을 한 번 보내고 닫는다", async () => {
    const { sent } = await renderIt();
    await waitFor(() => expect(screen.getByRole("button", { name: FOLD })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: FOLD }));
    await fireEvent.press(await screen.findByRole("button", { name: "돌려줘" }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(sent.map((s) => s.choice)).toEqual(["cancel"]);
  });

  it("안 할래요는 서버를 부르지 않고 닫는다", async () => {
    const { app } = await renderIt();
    await waitFor(() => expect(screen.getByRole("button", { name: FOLD })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: FOLD }));
    await fireEvent.press(await screen.findByRole("button", { name: "안 할래요" }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(app.mockApi.count("POST /api/market/deals/d1/not-met")).toBe(0);
  });

  it("서버 오류면 시트 그대로 busy만 풀고 자동으로 다시 하지 않는다", async () => {
    const { app } = await renderIt({ "POST /api/market/deals/d1/not-met": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: FOLD })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: FOLD }));
    await fireEvent.press(await screen.findByRole("button", { name: "돌려줘" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/market/deals/d1/not-met")).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "돌려줘" })).not.toBeDisabled());
    await new Promise((r) => setTimeout(r, 50));
    expect(app.mockApi.count("POST /api/market/deals/d1/not-met")).toBe(1);
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("다시 잡기 한도(MARKET_RESCHEDULE_LIMIT)도 시트 그대로, 거래 접기는 누를 수 있다", async () => {
    const { app } = await renderIt({ "POST /api/market/deals/d1/not-met": { status: 409, body: { error: { code: "MARKET_RESCHEDULE_LIMIT", message: "x" } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: RESCHEDULE })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: RESCHEDULE }));
    await waitFor(() => expect(app.mockApi.count("POST /api/market/deals/d1/not-met")).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: FOLD })).not.toBeDisabled());
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("응답을 못 받고 다시 누르면 같은 키 (사람이 누를 때만), 다른 선택은 다른 키", async () => {
    const keys: string[] = [];
    const { app } = await renderIt({
      "POST /api/market/deals/d1/not-met": ({ headers }) => {
        keys.push(headers["Idempotency-Key"] ?? "");
        throw new TypeError("network lost");
      },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: FOLD })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: FOLD }));
    await fireEvent.press(await screen.findByRole("button", { name: "돌려줘" }));
    await waitFor(() => expect(keys.length).toBeGreaterThan(0));
    await waitFor(() => expect(screen.getByRole("button", { name: "돌려줘" })).not.toBeDisabled());
    const afterFirst = keys.length;
    await new Promise((r) => setTimeout(r, 50));
    expect(keys).toHaveLength(afterFirst); // 자동으로 다시 보내지 않는다
    await fireEvent.press(screen.getByRole("button", { name: "돌려줘" }));
    await waitFor(() => expect(keys.length).toBeGreaterThan(afterFirst));
    expect(new Set(keys).size).toBe(1);
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(app.mockApi.count("POST /api/market/deals/d1/not-met")).toBe(keys.length);
  });

  it("거래 상태가 바뀌어 거절되면(MARKET_DEAL_EXPIRED) 시트를 닫는다", async () => {
    await renderIt({ "POST /api/market/deals/d1/not-met": { status: 409, body: { error: { code: "MARKET_DEAL_EXPIRED", message: "x" } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: RESCHEDULE })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: RESCHEDULE }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
  });

  it("끊기면 줄과 돌려줘가 꺼진다", async () => {
    await renderIt();
    await waitFor(() => expect(screen.getByRole("button", { name: FOLD })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: FOLD }));
    await screen.findByRole("button", { name: "돌려줘" });
    await waitFor(() => useOnlineStore.setState({ online: false }));
    await waitFor(() => expect(screen.getByRole("button", { name: "돌려줘" })).toBeDisabled());
  });

  it("서버가 200으로 답해도 거래 접기가 아직 funded(체인 결과 모름)면 닫지 않고 거래를 다시 읽는다, 자동으로 다시 보내지 않는다", async () => {
    const { app } = await renderIt({ "POST /api/market/deals/d1/not-met": { body: deal() } });
    await waitFor(() => expect(screen.getByRole("button", { name: FOLD })).not.toBeDisabled());
    await fireEvent.press(screen.getByRole("button", { name: FOLD }));
    const reads = app.mockApi.count("GET /api/market/deals/d1");
    await fireEvent.press(await screen.findByRole("button", { name: "돌려줘" }));
    await waitFor(() => expect(app.mockApi.count("GET /api/market/deals/d1")).toBeGreaterThan(reads));
    await waitFor(() => expect(screen.getByRole("button", { name: "돌려줘" })).not.toBeDisabled());
    expect(mockRouter.back).not.toHaveBeenCalled();
    expect(app.mockApi.count("POST /api/market/deals/d1/not-met")).toBe(1);
  });

  it("다시 잡기에 서버가 다른 횟수의 거래를 그대로 돌려주면(낡은 횟수, 아무것도 안 함) 닫지 않는다", async () => {
    await renderIt({ "POST /api/market/deals/d1/not-met": { body: deal({ rescheduleCount: 2 }) } });
    await waitFor(() => expect(screen.getByRole("button", { name: RESCHEDULE })).not.toBeDisabled());
    await fireEvent.press(screen.getByRole("button", { name: RESCHEDULE }));
    await waitFor(() => expect(screen.getByRole("button", { name: RESCHEDULE })).not.toBeDisabled());
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("보내는 중에 거래가 바뀌고(건넴) 보내기가 다른 오류로 끝나면 빈 시트를 남기지 않고 닫는다 (한 번)", async () => {
    const qc: { current?: { invalidateQueries: (f: { queryKey: readonly unknown[] }) => Promise<void> } } = {};
    const view = await renderIt({
      "POST /api/market/deals/d1/not-met": async () => {
        view.app.mockApi.on("GET /api/market/deals/d1", { body: deal({ status: "handed" }) });
        await qc.current?.invalidateQueries({ queryKey: dealKey("d1") });
        return { status: 500, body: { error: { code: "INTERNAL", message: "x" } } };
      },
    });
    qc.current = view.queryClient;
    await waitFor(() => expect(screen.getByRole("button", { name: RESCHEDULE })).not.toBeDisabled());
    await fireEvent.press(screen.getByRole("button", { name: RESCHEDULE }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    await new Promise((r) => setTimeout(r, 50));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("시트가 열린 뒤 새로 읽기 전에는 줄이 꺼져 있다 (캐시의 낡은 횟수로 보내지 않는다)", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, "GET /api/market/deals/d1": async () => (await gate, { body: deal() }) } });
    const view = await renderWithApp(<NotMetSheetContainer id="d1" />, app, { me: ME });
    view.queryClient.setQueryData(dealKey("d1"), deal());
    await waitFor(() => expect(screen.getByRole("button", { name: RESCHEDULE })).toBeDisabled());
    release();
    await waitFor(() => expect(screen.getByRole("button", { name: RESCHEDULE })).not.toBeDisabled());
  });

  it("돈 맡김이 아닌 거래(건넴)나 구매자가 열면 빈 시트를 남기지 않고 닫는다", async () => {
    await renderIt({}, { status: "handed" });
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    resetRouter();
    await renderIt({}, { role: "buyer" });
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
  });
});
