import { screen, waitFor } from "@testing-library/react-native";
import type { ErrandView } from "@yongi/shared";
import { renderChatHarness } from "../../../testing/chat";
import { resetRouter } from "../../../testing/router";
import { ErrandListContainer } from "../../errands/containers/ErrandListContainer";
import { ChatThreadContainer } from "../containers/ChatThreadContainer";
import { useErrandSync } from "./use-errand-sync";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

const lunch = (label: string): ErrandView => ({ id: "e1", kind: "order", status: "done", icon: "order", title: "점심, 김밥 외 1개", sub: "주문 서비스", amount: "9,500원", statusTag: { label, tone: "muted" }, struck: false, dayLabel: "오늘" });

/** 대화 목록이 스트림을 붙이고, 탭 틀의 `useErrandSync`가 사건을 듣는다 (둘 다 한 번씩) */
function Screen() {
  useErrandSync();
  return (
    <>
      <ChatThreadContainer />
      <ErrandListContainer />
    </>
  );
}

beforeEach(resetRouter);

describe("스트림 사건으로 읽기 캐시 맞추기 (errands.md 실시간)", () => {
  it("심부름 사건(errand)이 오면 내역을 다시 읽어 그 행이 바뀐다", async () => {
    let label = "하는 중";
    const { push, app } = await renderChatHarness(<Screen />, { handlers: { "GET /api/errands": () => ({ body: { errands: [lunch(label)] } }) } });
    await waitFor(() => expect(screen.getByText("하는 중", { exact: true })).toBeTruthy());
    label = "다녀옴";
    await push({ type: "errand", errand: lunch("다녀옴") });
    await waitFor(() => expect(screen.getAllByText("다녀옴").length).toBeGreaterThan(1));
    expect(app.mockApi.count("GET /api/errands")).toBe(2);
  });
});
