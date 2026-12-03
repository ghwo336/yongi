import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ChatHistoryItem } from "@yongi/shared";
import { FlatList } from "react-native";
import { ME } from "../../../testing/chat";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { emitTabRepress } from "../../layout/tab-press";
import { useOnlineStore } from "../../net/use-online";
import { ChatThreadContainer } from "./ChatThreadContainer";

const hist = (eventId: string, text: string): ChatHistoryItem => ({ eventId, atMs: 1, event: { type: "say", messageId: "m" + eventId, text } });

beforeEach(() => {
  useOnlineStore.setState({ online: true });
});

/** 처음 읽기와 위로 넘기기 요청만 (스트림이 끊긴 뒤 메우는 `since` 읽기는 뺀다) */
const pages = (app: { mockApi: { requests: { key: string; query: Record<string, string> }[] } }) =>
  app.mockApi.requests.filter((r) => r.key === "GET /api/chat/history" && r.query.since === undefined).map((r) => r.query.cursor);

async function renderThread(handler: (cursor: string | undefined) => { messages: ChatHistoryItem[]; nextCursor?: string } | Promise<{ messages: ChatHistoryItem[]; nextCursor?: string }>) {
  const app = createTestApp({
    handlers: {
      "GET /api/me": { body: ME },
      "GET /api/chat/history": async ({ url }) => ({ body: await handler(url.searchParams.get("cursor") ?? undefined) }),
      "GET /api/suggestions": { body: { suggestions: [] } },
    },
  });
  const view = await renderWithApp(<ChatThreadContainer />, app, { me: ME });
  return { app, ...view };
}

describe("대화 위로 스크롤: 옛 기록 (conversation.md 이어받기)", () => {
  it("위 끝에 닿으면 cursor로 옛 쪽을 가져와 합치고, 끝나면 더 부르지 않는다", async () => {
    const { app } = await renderThread((cursor) =>
      cursor === undefined ? { messages: [hist("0002", "둘째 말"), hist("0003", "셋째 말")], nextCursor: "0002" } : { messages: [hist("0001", "첫째 말")] },
    );
    await waitFor(() => expect(screen.getByText("셋째 말")).toBeTruthy());
    expect(screen.queryByText("첫째 말")).toBeNull();
    await fireEvent(screen.getByTestId("message-list"), "endReached");
    await waitFor(() => expect(screen.getByText("첫째 말")).toBeTruthy());
    expect(pages(app)).toEqual([undefined, "0002"]);
    expect(screen.getByText("둘째 말")).toBeTruthy();
    await fireEvent(screen.getByTestId("message-list"), "endReached");
    await act(async () => undefined);
    expect(pages(app)).toEqual([undefined, "0002"]);
  });

  it("처음부터 다음 쪽이 없으면 부르지 않는다", async () => {
    const { app } = await renderThread(() => ({ messages: [hist("0001", "하나뿐")] }));
    await waitFor(() => expect(screen.getByText("하나뿐")).toBeTruthy());
    await fireEvent(screen.getByTestId("message-list"), "endReached");
    await act(async () => undefined);
    expect(pages(app)).toEqual([undefined]);
  });

  it("가져오는 동안은 겹쳐 부르지 않고, 점이 보인다", async () => {
    let release: () => void = () => undefined;
    const { app } = await renderThread((cursor) =>
      cursor === undefined ? { messages: [hist("0002", "둘째 말")], nextCursor: "0002" } : new Promise((resolve) => (release = () => resolve({ messages: [hist("0001", "첫째 말")] }))),
    );
    await waitFor(() => expect(screen.getByText("둘째 말")).toBeTruthy());
    await fireEvent(screen.getByTestId("message-list"), "endReached");
    await fireEvent(screen.getByTestId("message-list"), "endReached");
    await waitFor(() => expect(pages(app)).toHaveLength(2));
    await act(async () => release());
    await waitFor(() => expect(screen.getByText("첫째 말")).toBeTruthy());
    expect(pages(app)).toHaveLength(2);
  });

  it("옛 쪽을 못 받으면 조용히 멈추고 다시 닿으면 같은 커서로 다시 묻는다", async () => {
    let fail = true;
    const { app } = await renderThread((cursor) => {
      if (cursor === undefined) return { messages: [hist("0002", "둘째 말")], nextCursor: "0002" };
      if (fail) throw new Error("connection reset");
      return { messages: [hist("0001", "첫째 말")] };
    });
    await waitFor(() => expect(screen.getByText("둘째 말")).toBeTruthy());
    await fireEvent(screen.getByTestId("message-list"), "endReached");
    await waitFor(() => expect(pages(app)).toHaveLength(2));
    await act(async () => undefined);
    fail = false;
    await fireEvent(screen.getByTestId("message-list"), "endReached");
    await waitFor(() => expect(screen.getByText("첫째 말")).toBeTruthy());
    expect(pages(app)).toEqual([undefined, "0002", "0002"]);
  });
});

describe("대화 탭 다시 누름", () => {
  it("맨 아래(뒤집힌 목록의 offset 0)로 스크롤한다", async () => {
    const spy = jest.spyOn(FlatList.prototype, "scrollToOffset").mockImplementation(() => undefined);
    await renderThread(() => ({ messages: [hist("0001", "하나")] }));
    await waitFor(() => expect(screen.getByText("하나")).toBeTruthy());
    emitTabRepress("errands");
    expect(spy).not.toHaveBeenCalled();
    emitTabRepress("chat");
    expect(spy).toHaveBeenCalledWith({ offset: 0, animated: true });
    spy.mockRestore();
  });
});
