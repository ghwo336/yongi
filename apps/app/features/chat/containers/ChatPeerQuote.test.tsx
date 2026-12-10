// design: AskSellerQuote.dc.html 2026-12-09f
// design: DevAnswers1209f.dc.html 2026-12-09f
// design: DevAnswers1210.dc.html 2026-12-10
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ChatEvent, ChatHistoryItem } from "@yongi/shared";
import { SseHttpError } from "../../../lib/sse";
import type { SseFrame, SseRequest, SseTransport } from "../../../lib/sse";
import { meReply } from "../../../testing/mock-api";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { useOnlineStore } from "../../net/use-online";
import { resetSendMessageState } from "../hooks/use-send-message";
import { useChatNavStore } from "../store/chat-nav-store";
import { useDraftStore } from "../store/draft-store";
import { usePhotoTrayStore } from "../store/photo-tray-store";
import { useScrollStore } from "../store/scroll-store";
import { ChatHeaderContainer } from "./ChatHeaderContainer";
import { ChatThreadContainer } from "./ChatThreadContainer";
import { ComposerContainer } from "./ComposerContainer";

const ME = meReply({ verified: true, species: "flower", yongiName: "꽃용이", awake: true });
const QUESTION_ID = "deal-1.1733700000000";
const quote: ChatHistoryItem = {
  eventId: "00000000-0000-7000-8000-000000000002",
  atMs: 2,
  event: { type: "peer_question", questionId: QUESTION_ID, peerName: "별용이", peerSpecies: "star", itemTitle: "에어팟 프로 2세대", text: "혹시 정품 영수증도 같이 주실 수 있나요?", status: "open" },
};
const bubble: ChatHistoryItem = {
  eventId: "00000000-0000-7000-8000-000000000001",
  atMs: 1,
  event: { type: "say", messageId: "s1", text: "에어팟 프로 2세대 거래에서 별용이가 물어본 게 있어용. 답해 주면 전할게용." },
};
const data = (event: ChatEvent): SseFrame => ({ data: JSON.stringify(event) });

function Screen() {
  return (
    <>
      <ChatHeaderContainer />
      <ChatThreadContainer />
      <ComposerContainer />
    </>
  );
}

async function renderQuote(messages: ChatHistoryItem[], post: (request: SseRequest, onFrame: (f: SseFrame) => void) => Promise<void> = async (_r, onFrame) => onFrame(data({ type: "done", messageId: "x" }))) {
  const posts: SseRequest[] = [];
  const sse: SseTransport = (request, onFrame) => {
    if (request.method === "POST") {
      posts.push(request);
      return post(request, onFrame);
    }
    return new Promise<void>(() => undefined);
  };
  const app = createTestApp({ sse, handlers: { "GET /api/me": { body: ME }, "GET /api/chat/history": { body: { messages } } } });
  await renderWithApp(<Screen />, app, { me: ME });
  await waitFor(() => expect(screen.getByPlaceholderText("꽃용이에게 시키기")).toBeTruthy());
  return { posts };
}

const bodyOf = (request: SseRequest | undefined): { text: string; clientMessageId: string; replyTo?: string } => JSON.parse(request?.body ?? "{}");

beforeEach(() => {
  useOnlineStore.setState({ online: true });
  useDraftStore.setState({ draft: "", replyTo: undefined });
  useChatNavStore.setState({ focusComposer: false });
  useScrollStore.setState({ atBottom: true });
  resetSendMessageState();
});

describe("상대 물음 인용 카드 (DR-102)", () => {
  it("물음 사건은 인용 카드로 그려진다: 머리 줄 (조사 붙임), 원문, 답하기", async () => {
    await renderQuote([bubble, quote]);
    await waitFor(() => expect(screen.getByText("별용이가 물어봤어요 · 에어팟 프로 2세대")).toBeTruthy());
    expect(screen.getByText("혹시 정품 영수증도 같이 주실 수 있나요?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "답하기" })).toBeTruthy();
    // 용이 말풍선에는 물음 원문이 없다
    expect(screen.getByText(/물어본 게 있어용\. 답해 주면 전할게용\./)).toBeTruthy();
  });

  it("답하기를 누르면 입력칸 위에 답하는 중 띠가 서고 입력칸에 초점을 달라고 부탁한다", async () => {
    await renderQuote([bubble, quote]);
    await waitFor(() => expect(screen.getByRole("button", { name: "답하기" })).toBeTruthy());
    expect(screen.queryByTestId("composer-reply-band")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "답하기" }));
    await waitFor(() => expect(screen.getByTestId("composer-reply-band")).toBeTruthy());
    expect(screen.getByLabelText("별용이에게 답하는 중")).toBeTruthy();
    expect(useDraftStore.getState().replyTo).toEqual({ questionId: QUESTION_ID, peerName: "별용이" });
  });

  it("x는 띠만 닫는다. 띠 없이 보낸 말은 보통 말이다 (replyTo 없음)", async () => {
    const { posts } = await renderQuote([bubble, quote]);
    await fireEvent.press(await screen.findByRole("button", { name: "답하기" }));
    await fireEvent.press(await screen.findByRole("button", { name: "답하기 취소" }));
    expect(screen.queryByTestId("composer-reply-band")).toBeNull();
    expect(useDraftStore.getState().replyTo).toBeUndefined();
    await fireEvent.changeText(screen.getByPlaceholderText("꽃용이에게 시키기"), "내일 아침 9시에 깨워 줘");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(bodyOf(posts[0]).replyTo).toBeUndefined();
  });

  it("띠가 있을 때 보내면 replyTo로 가고 띠가 꺼지고, 전해지면 인용 카드가 전했어요가 된다 (모델 답 기다림 점 없음)", async () => {
    const { posts } = await renderQuote([bubble, quote]);
    await fireEvent.press(await screen.findByRole("button", { name: "답하기" }));
    await fireEvent.changeText(await screen.findByPlaceholderText("꽃용이에게 시키기"), "네, 정품이고 영수증도 있어요");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(posts).toHaveLength(1));
    expect(bodyOf(posts[0])).toMatchObject({ text: "네, 정품이고 영수증도 있어요", replyTo: QUESTION_ID });
    expect(screen.queryByTestId("composer-reply-band")).toBeNull();
    await waitFor(() => expect(screen.getByText("답을 별용이에게 전했어요")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "답하기" })).toBeNull();
    expect(screen.getByText("네, 정품이고 영수증도 있어요")).toBeTruthy();
    expect(screen.queryByTestId("bubble-waiting")).toBeNull();
    expect(screen.queryByRole("button", { name: "멈추기" })).toBeNull();
  });

  it("기록에 replyTo가 있는 내 말이 있으면 다시 열어도 전했어요로 보인다", async () => {
    const reply: ChatHistoryItem = { eventId: "00000000-0000-7000-8000-000000000003", atMs: 3, event: { type: "user", text: "네, 있어요", replyTo: QUESTION_ID } };
    await renderQuote([bubble, quote, reply]);
    await waitFor(() => expect(screen.getByText("답을 별용이에게 전했어요")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "답하기" })).toBeNull();
  });

  it("replyTo 없는 보통 내 말은 인용 카드를 답함으로 바꾸지 않는다", async () => {
    const plain: ChatHistoryItem = { eventId: "00000000-0000-7000-8000-000000000003", atMs: 3, event: { type: "user", text: "네, 있어요" } };
    await renderQuote([bubble, quote, plain]);
    await waitFor(() => expect(screen.getByRole("button", { name: "답하기" })).toBeTruthy());
    expect(screen.queryByText("답을 별용이에게 전했어요")).toBeNull();
  });

  it("닫힌 물음(MARKET_QUESTION_CLOSED)이면 내 말풍선 아래 한 줄이고 다시 보내기가 없다. 띠는 걷히고 인용 카드는 닫힘 모양이 된다 (DR-105)", async () => {
    await renderQuote([bubble, quote], async () => {
      throw new SseHttpError(409, { code: "MARKET_QUESTION_CLOSED" });
    });
    await fireEvent.press(await screen.findByRole("button", { name: "답하기" }));
    await fireEvent.changeText(await screen.findByPlaceholderText("꽃용이에게 시키기"), "네");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(screen.getByText("이미 닫힌 물음이라 전하지 못했어요")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "다시 보내기" })).toBeNull();
    expect(screen.queryByText("답을 별용이에게 전했어요")).toBeNull();
    expect(screen.queryByTestId("composer-reply-band")).toBeNull();
    expect(useDraftStore.getState().replyTo).toBeUndefined();
    await waitFor(() => expect(screen.getByText("물음이 닫혔어요. 답하지 않아도 돼요")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "답하기" })).toBeNull();
  });

  it("서버가 준 물음 상태: answered(다른 기기에서 답함)는 전했어요, closed(기한 지남)는 닫혔어요, 둘 다 답하기가 없다 (DR-105)", async () => {
    const other = (id: string, status: "answered" | "closed"): ChatHistoryItem => ({ ...quote, eventId: "00000000-0000-7000-8000-00000000000" + id, event: { ...(quote.event as Extract<ChatEvent, { type: "peer_question" }>), questionId: "deal-2." + id, status } });
    await renderQuote([bubble, other("5", "answered"), other("6", "closed")]);
    await waitFor(() => expect(screen.getByText("답을 별용이에게 전했어요")).toBeTruthy());
    expect(screen.getByText("물음이 닫혔어요. 답하지 않아도 돼요")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "답하기" })).toBeNull();
  });

  it("다른 실패는 보통 말처럼 답을 받지 못했어요 + 다시 보내기이고, 다시 보내면 같은 replyTo와 같은 clientMessageId로 간다", async () => {
    let calls = 0;
    const { posts } = await renderQuote([bubble, quote], async (_request, onFrame) => {
      calls += 1;
      if (calls === 1) throw new SseHttpError(503, { code: "SERVICE_UNAVAILABLE" });
      onFrame(data({ type: "done", messageId: "x" }));
    });
    await fireEvent.press(await screen.findByRole("button", { name: "답하기" }));
    await fireEvent.changeText(await screen.findByPlaceholderText("꽃용이에게 시키기"), "네");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 보내기" })).toBeTruthy());
    expect(screen.queryByText("답을 별용이에게 전했어요")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "다시 보내기" }));
    await waitFor(() => expect(posts).toHaveLength(2));
    expect(bodyOf(posts[1])).toMatchObject({ replyTo: QUESTION_ID, clientMessageId: bodyOf(posts[0]).clientMessageId });
    await waitFor(() => expect(screen.getByText("답을 별용이에게 전했어요")).toBeTruthy());
  });

  it("300자를 넘는 답은 서버에 보내지 않고 같은 말이 너무 길어요 (300자) + 고쳐 쓰기. 고쳐 쓰기는 글과 띠를 되살린다", async () => {
    const { posts } = await renderQuote([bubble, quote]);
    await fireEvent.press(await screen.findByRole("button", { name: "답하기" }));
    await fireEvent.changeText(await screen.findByPlaceholderText("꽃용이에게 시키기"), "가".repeat(301));
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(screen.getByText("말이 너무 길어요. 300자까지 보낼 수 있어요")).toBeTruthy());
    expect(posts).toHaveLength(0);
    expect(screen.queryByText("답을 별용이에게 전했어요")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "고쳐 쓰기" }));
    await waitFor(() => expect(screen.getByDisplayValue("가".repeat(301))).toBeTruthy());
    expect(screen.getByTestId("composer-reply-band")).toBeTruthy();
    expect(useDraftStore.getState().replyTo).toEqual({ questionId: QUESTION_ID, peerName: "별용이" });
  });

  it("답하기를 누르면 미리 보기 사진은 비워지고, 띠가 있는 동안 사진 버튼은 꺼진다. 글이 없으면 보내지 않는다", async () => {
    usePhotoTrayStore.setState({ items: [{ key: 1, file: { uri: "file:///a.jpg", name: "a.jpg", type: "image/jpeg" }, state: "done", photoId: "p1", w: 10, h: 10 }] });
    const { posts } = await renderQuote([bubble, quote]);
    await fireEvent.press(await screen.findByRole("button", { name: "답하기" }));
    await waitFor(() => expect(usePhotoTrayStore.getState().items).toHaveLength(0));
    expect(screen.getByRole("button", { name: "사진 보내기" })).toBeDisabled();
    await fireEvent(screen.getByPlaceholderText("꽃용이에게 시키기"), "submitEditing");
    expect(posts).toHaveLength(0);
    expect(useDraftStore.getState().replyTo).toBeDefined();
  });
});
