import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { ME } from "../../../testing/chat";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { PagerContext } from "../../layout/tab-pager/pager-context";
import type { Pager } from "../../layout/tab-pager/pager-context";
import { useOnlineStore } from "../../net/use-online";
import { ChatThreadContainer } from "./ChatThreadContainer";

beforeEach(() => {
  useOnlineStore.setState({ online: true });
});

describe("대화 목록 관성 스크롤과 탭 밀기 (DR-87)", () => {
  it("관성 스크롤이 시작되면 탭 틀에 알리고, 멈추면 푼다", async () => {
    const setMomentum = jest.fn();
    const pager = { position: { value: 0 }, width: { value: 390 }, currentIndex: { value: 0 }, zoneTouch: { value: false }, setMomentum, register: jest.fn() } as unknown as Pager;
    const app = createTestApp({
      handlers: {
        "GET /api/me": { body: ME },
        "GET /api/chat/history": { body: { messages: [{ eventId: "1", atMs: 1, event: { type: "say", messageId: "m1", text: "안녕하세요" } }] } },
        "GET /api/suggestions": { body: { suggestions: [] } },
      },
    });
    await renderWithApp(
      <PagerContext.Provider value={pager}>
        <ChatThreadContainer />
      </PagerContext.Provider>,
      app,
      { me: ME },
    );
    await waitFor(() => expect(screen.getByText("안녕하세요")).toBeTruthy());
    await fireEvent(screen.getByTestId("message-list"), "momentumScrollBegin");
    expect(setMomentum).toHaveBeenLastCalledWith(true);
    await fireEvent(screen.getByTestId("message-list"), "momentumScrollEnd");
    expect(setMomentum).toHaveBeenLastCalledWith(false);
  });
});
