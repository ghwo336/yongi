import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { StoredChatEvent, WriteCard } from "@yongi/shared";
import { renderChatHarness, item } from "../../../testing/chat";
import { mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { PagerContext } from "../../layout/tab-pager/pager-context";
import { useDraftStore } from "../store/draft-store";
import { usePhotoTrayStore } from "../store/photo-tray-store";
import { useScrollStore } from "../store/scroll-store";
import { ChatThreadContainer } from "./ChatThreadContainer";
import { ComposerContainer } from "./ComposerContainer";
import { PhotoCameraDeniedContainer } from "./PhotoCameraDeniedContainer";
import { PhotoSourceContainer } from "./PhotoSourceContainer";
import { PhotoViewerContainer } from "./PhotoViewerContainer";
import { resetSendMessageState } from "../hooks/use-send-message";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

const ID1 = "11111111-1111-4111-8111-111111111111";
const ID2 = "22222222-2222-4222-8222-222222222222";
const file = (n: number) => ({ uri: "file:///p" + String(n) + ".jpg", name: "p" + String(n) + ".jpg", type: "image/jpeg" as const });
const UPLOAD = "POST /api/chat/photos";
const upload = (id: string) => ({ body: { photoId: id, w: 1200, h: 1600, url: "https://img.test/" + id } });

function Screen() {
  return (
    <>
      <ChatThreadContainer />
      <ComposerContainer />
    </>
  );
}

const addPhotos = async (...files: ReturnType<typeof file>[]) => {
  await act(async () => {
    usePhotoTrayStore.getState().add(files);
    await Promise.resolve();
  });
};

beforeEach(() => {
  resetRouter();
  resetSendMessageState();
  useOnlineStore.setState({ online: true });
  useDraftStore.setState({ draft: "" });
  useScrollStore.setState({ atBottom: true });
  usePhotoTrayStore.getState().clear();
});

describe("사진 말풍선 (기록)", () => {
  it("사진과 글이 한 말로 오고, 사진 말풍선을 누르면 그 칸부터 크게 보기", async () => {
    await renderChatHarness(<ChatThreadContainer />, {
      history: [item("e01", { type: "user", text: "이거 캘린더에 넣어 줘", photos: [{ id: ID1, w: 800, h: 600, url: "https://img.test/1" }, { id: ID2, w: 800, h: 600, url: "https://img.test/2" }] })],
    });
    await waitFor(() => expect(screen.getByText("이거 캘린더에 넣어 줘")).toBeTruthy());
    expect(screen.getByRole("button", { name: "사진 2장, 크게 보기" })).toBeTruthy();
    await fireEvent.press(screen.getByTestId("photo-bubble-cell-1"));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: "/chat/photo/[messageId]", params: { messageId: "e01", index: "1" } });
  });

  it("사진만 보낸 말은 글 말풍선 없이 사진만", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", { type: "user", text: "", photos: [{ id: ID1, w: 800, h: 600, url: "https://img.test/1" }] })] });
    await waitFor(() => expect(screen.getByTestId("photo-bubble")).toBeTruthy());
    expect(screen.queryByText("나")).toBeNull();
  });

  it("보관 기간이 지난 사진(url null)은 회색 칸 글", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", { type: "user", text: "이거", photos: [{ id: ID1, w: 800, h: 600, url: null }] })] });
    await waitFor(() => expect(screen.getByText("보관 기간이 지난 사진이에요")).toBeTruthy());
  });

  it("그림을 못 불러오면 다시 불러오기를 눌렀을 때만 새 주소를 받는다 (자동 아님)", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: [item("e01", { type: "user", text: "이거", photos: [{ id: ID1, w: 800, h: 600, url: "https://img.test/old" }] })],
      handlers: { ["GET /api/chat/photos/" + ID1]: { body: { url: "https://img.test/new" } } },
    });
    await waitFor(() => expect(screen.getByTestId("photo-bubble-image-0")).toBeTruthy());
    await fireEvent(screen.getByTestId("photo-bubble-image-0"), "error");
    await waitFor(() => expect(screen.getByText("못 불러왔어요")).toBeTruthy());
    expect(app.mockApi.count("GET /api/chat/photos/" + ID1)).toBe(0);
    await fireEvent.press(screen.getByRole("button", { name: "못 불러왔어요, 다시 불러오기" }));
    await waitFor(() => expect(app.mockApi.count("GET /api/chat/photos/" + ID1)).toBe(1));
    await waitFor(() => expect(screen.getByTestId("photo-bubble-image-0").props.source).toEqual({ uri: "https://img.test/new" }));
  });
});

describe("사진 보내기 흐름 (Composer)", () => {
  it("사진 버튼은 시트를 연다 (키보드는 내린다)", async () => {
    await renderChatHarness(<Screen />);
    await waitFor(() => expect(screen.getByRole("button", { name: "사진 보내기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "사진 보내기" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/chat/photo-source");
  });

  it("고르면 바로 올리고, 다 올라가면 글 없이도 보낼 수 있고, 보내면 내 사진 말풍선과 함께 photoIds가 간다", async () => {
    const { app, requests } = await renderChatHarness(<Screen />, { handlers: { [UPLOAD]: upload(ID1) } });
    await waitFor(() => expect(screen.getByRole("button", { name: "사진 보내기" })).toBeTruthy());
    await addPhotos(file(1));
    await waitFor(() => expect(app.mockApi.count(UPLOAD)).toBe(1));
    await waitFor(() => expect(usePhotoTrayStore.getState().items[0]?.state).toBe("done"));
    expect(screen.getByRole("button", { name: "사진 1, 빼기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "보내기" }).props.accessibilityState).toEqual({ disabled: false });
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(requests.some((r) => r.method === "POST")).toBe(true));
    const post = requests.find((r) => r.method === "POST");
    expect(JSON.parse(String(post?.body))).toMatchObject({ text: "", photoIds: [ID1] });
    // 미리 보기는 비고, 내 말풍선에 기기 안 사본이 바로 그려진다
    expect(usePhotoTrayStore.getState().items).toHaveLength(0);
    await waitFor(() => expect(screen.getByTestId("photo-bubble-image-0").props.source).toEqual({ uri: "file:///p1.jpg" }));
  });

  it("글과 함께 보내면 사진 말풍선 아래 글 말풍선", async () => {
    const { requests } = await renderChatHarness(<Screen />, { handlers: { [UPLOAD]: upload(ID1) } });
    await waitFor(() => expect(screen.getByRole("button", { name: "사진 보내기" })).toBeTruthy());
    await addPhotos(file(1));
    await waitFor(() => expect(usePhotoTrayStore.getState().items[0]?.state).toBe("done"));
    await fireEvent.changeText(screen.getByTestId("composer-input"), "이거 캘린더에 넣어 줘");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(screen.getByTestId("photo-bubble")).toBeTruthy());
    expect(screen.getByText("이거 캘린더에 넣어 줘")).toBeTruthy();
    expect(JSON.parse(String(requests.find((r) => r.method === "POST")?.body))).toMatchObject({ text: "이거 캘린더에 넣어 줘", photoIds: [ID1] });
  });

  it("올리는 중에는 보내기 비활성이고 보내지 않는다 (글은 그대로)", async () => {
    const { requests } = await renderChatHarness(<Screen />, { handlers: { [UPLOAD]: () => new Promise(() => undefined) as never } });
    await waitFor(() => expect(screen.getByRole("button", { name: "사진 보내기" })).toBeTruthy());
    await addPhotos(file(1));
    await waitFor(() => expect(usePhotoTrayStore.getState().items[0]?.state).toBe("uploading"));
    await fireEvent.changeText(screen.getByTestId("composer-input"), "곧 보낼게");
    expect(screen.getByRole("button", { name: "보내기" }).props.accessibilityState).toEqual({ disabled: true });
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    expect(requests.some((r) => r.method === "POST")).toBe(false);
    expect(useDraftStore.getState().draft).toBe("곧 보낼게");
  });

  it("올리기 실패: 실패 칸과 알림 한 줄, 보내기 비활성. 누르면 그 칸만 다시 올리고(자동 아님) 되면 풀린다", async () => {
    let calls = 0;
    const { app } = await renderChatHarness(<Screen />, { handlers: { [UPLOAD]: () => (++calls === 1 ? { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } : upload(ID1)) } });
    await waitFor(() => expect(screen.getByRole("button", { name: "사진 보내기" })).toBeTruthy());
    await addPhotos(file(1));
    await waitFor(() => expect(usePhotoTrayStore.getState().items[0]?.state).toBe("failed"));
    expect(screen.getByText("1장을 못 올렸어요. 사진을 눌러 다시 올리거나 빼 주세요.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "보내기" }).props.accessibilityState).toEqual({ disabled: true });
    expect(app.mockApi.count(UPLOAD)).toBe(1);
    await fireEvent.press(screen.getByRole("button", { name: "사진 1, 다시 올리기" }));
    await waitFor(() => expect(usePhotoTrayStore.getState().items[0]?.state).toBe("done"));
    expect(app.mockApi.count(UPLOAD)).toBe(2);
    expect(screen.queryByText("1장을 못 올렸어요. 사진을 눌러 다시 올리거나 빼 주세요.")).toBeNull();
  });

  it("실패한 칸을 빼면 남은 칸이 다 올라간 것이라 보낼 수 있다", async () => {
    await renderChatHarness(<Screen />, { handlers: { [UPLOAD]: { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "사진 보내기" })).toBeTruthy());
    await addPhotos(file(1));
    await waitFor(() => expect(usePhotoTrayStore.getState().items[0]?.state).toBe("failed"));
    await fireEvent.press(screen.getByRole("button", { name: "사진 1, 빼기" }));
    expect(usePhotoTrayStore.getState().items).toHaveLength(0);
    expect(screen.queryByTestId("photo-tray")).toBeNull();
  });

  it("시간당 한도(CHAT_PHOTO_LIMIT)는 다른 알림 글", async () => {
    await renderChatHarness(<Screen />, { handlers: { [UPLOAD]: { status: 429, body: { error: { code: "CHAT_PHOTO_LIMIT", message: "x" } } } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "사진 보내기" })).toBeTruthy());
    await addPhotos(file(1));
    await waitFor(() => expect(screen.getByText("지금은 사진을 더 보낼 수 없어요. 잠시 뒤 다시 해 주세요.")).toBeTruthy());
  });

  it("끊김: 사진 버튼 비활성, 올리는 중인 칸은 실패로, 다시 올리기는 안 되고 빼기만", async () => {
    const { app } = await renderChatHarness(<Screen />, { handlers: { [UPLOAD]: () => new Promise(() => undefined) as never } });
    await waitFor(() => expect(screen.getByRole("button", { name: "사진 보내기" })).toBeTruthy());
    await addPhotos(file(1));
    await waitFor(() => expect(usePhotoTrayStore.getState().items[0]?.state).toBe("uploading"));
    await act(async () => useOnlineStore.setState({ online: false }));
    await waitFor(() => expect(usePhotoTrayStore.getState().items[0]?.state).toBe("failed"));
    expect(screen.getByRole("button", { name: "사진 보내기" }).props.accessibilityState).toEqual({ disabled: true });
    await fireEvent.press(screen.getByTestId("photo-thumb-cell"));
    expect(usePhotoTrayStore.getState().items[0]?.state).toBe("failed");
    expect(app.mockApi.count(UPLOAD)).toBe(1);
    await fireEvent.press(screen.getByRole("button", { name: "사진 1, 빼기" }));
    expect(usePhotoTrayStore.getState().items).toHaveLength(0);
  });

  it("4장이면 사진 버튼 비활성, 넘치는 것은 넣지 않고 알림 한 줄", async () => {
    await renderChatHarness(<Screen />, { handlers: { [UPLOAD]: upload(ID1) } });
    await waitFor(() => expect(screen.getByRole("button", { name: "사진 보내기" })).toBeTruthy());
    await addPhotos(file(1), file(2), file(3), file(4), file(5));
    expect(usePhotoTrayStore.getState().items).toHaveLength(4);
    await waitFor(() => expect(usePhotoTrayStore.getState().items.every((i) => i.state === "done")).toBe(true));
    expect(screen.getByText("한 번에 4장까지예요. 앞의 4장만 넣었어요.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "사진 보내기" }).props.accessibilityState).toEqual({ disabled: true });
  });

  it("20MB 넘는 사진은 알림 한 줄 (칸 없이도 보인다)", async () => {
    await renderChatHarness(<Screen />);
    await waitFor(() => expect(screen.getByRole("button", { name: "사진 보내기" })).toBeTruthy());
    await act(async () => usePhotoTrayStore.getState().add([], 1));
    expect(screen.getByText("20MB가 넘는 사진은 보낼 수 없어요.")).toBeTruthy();
  });

  it("보내기가 서버에 닿지 않으면 '다시 보내기'가 같은 사진 id로 다시 보낸다 (다시 올리지 않는다, DR-90)", async () => {
    const { app } = await renderChatHarness(<Screen />, { handlers: { [UPLOAD]: upload(ID1) } });
    const posts: { body?: string }[] = [];
    let attempts = 0;
    (app.services as { sse: unknown }).sse = (request: { method: string; body?: string }) => {
      if (request.method !== "POST") return new Promise<void>(() => undefined);
      posts.push(request);
      attempts += 1;
      return attempts === 1 ? Promise.reject(new Error("net")) : Promise.resolve();
    };
    await waitFor(() => expect(screen.getByRole("button", { name: "사진 보내기" })).toBeTruthy());
    await addPhotos(file(1));
    await waitFor(() => expect(usePhotoTrayStore.getState().items[0]?.state).toBe("done"));
    await fireEvent.changeText(screen.getByTestId("composer-input"), "이거");
    await fireEvent.press(screen.getByRole("button", { name: "보내기" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 보내기" })).toBeTruthy());
    expect(usePhotoTrayStore.getState().items).toHaveLength(0);
    await fireEvent.press(screen.getByRole("button", { name: "다시 보내기" }));
    await waitFor(() => expect(posts).toHaveLength(2));
    const bodies = posts.map((p) => JSON.parse(p.body ?? "{}") as { clientMessageId: string; photoIds: string[] });
    expect(bodies[1]?.photoIds).toEqual(bodies[0]?.photoIds);
    expect(bodies[1]?.clientMessageId).toBe(bodies[0]?.clientMessageId);
    expect(app.mockApi.count(UPLOAD)).toBe(1);
  });

  it("입력창 안 미리 보기에서 시작한 가로 끌기는 탭 밀기가 아니다 (구역)", async () => {
    const zoneTouch = { value: false };
    const pager = { position: { value: 0 }, width: { value: 390 }, currentIndex: { value: 0 }, zoneTouch, setMomentum: () => undefined, register: () => undefined };
    await renderChatHarness(
      <PagerContext.Provider value={pager as never}>
        <Screen />
      </PagerContext.Provider>,
      { handlers: { [UPLOAD]: upload(ID1) } },
    );
    await waitFor(() => expect(screen.getByRole("button", { name: "사진 보내기" })).toBeTruthy());
    await addPhotos(file(1));
    await waitFor(() => expect(screen.getByTestId("photo-tray")).toBeTruthy());
    await fireEvent(screen.getByTestId("photo-tray"), "touchStart");
    expect(zoneTouch.value).toBe(true);
  });
});

describe("시트와 고르기", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it("앨범에서 고르기: 시트를 닫고 남은 장수만큼 고르고 칸이 선다", async () => {
    const { app } = await renderChatHarness(<PhotoSourceContainer />);
    app.photos.pick.mockResolvedValue(Object.assign([file(1), file(2)], { tooLarge: 0 }));
    await act(async () => usePhotoTrayStore.getState().add([file(9)]));
    await fireEvent.press(screen.getByRole("button", { name: "앨범에서 고르기" }));
    expect(mockRouter.back).toHaveBeenCalled();
    await act(async () => void jest.advanceTimersByTime(500));
    expect(app.photos.pick).toHaveBeenCalledWith(3);
    expect(usePhotoTrayStore.getState().items).toHaveLength(3);
  });

  it("앨범 고르기에서 20MB 넘는 것이 있으면 알림", async () => {
    const { app } = await renderChatHarness(<PhotoSourceContainer />);
    app.photos.pick.mockResolvedValue(Object.assign([], { tooLarge: 1 }));
    await fireEvent.press(screen.getByRole("button", { name: "앨범에서 고르기" }));
    await act(async () => void jest.advanceTimersByTime(500));
    expect(usePhotoTrayStore.getState().notice).toBe("tooLarge");
  });

  it("사진 찍기: 찍으면 칸이 서고, 권한이 꺼져 있으면 카메라 꺼짐 시트", async () => {
    const { app } = await renderChatHarness(<PhotoSourceContainer />);
    app.photos.capture.mockResolvedValueOnce({ status: "ok", photo: file(1) });
    await fireEvent.press(screen.getByRole("button", { name: "사진 찍기" }));
    await act(async () => void jest.advanceTimersByTime(500));
    expect(usePhotoTrayStore.getState().items).toHaveLength(1);
    app.photos.capture.mockResolvedValueOnce({ status: "denied" });
    await fireEvent.press(screen.getByRole("button", { name: "사진 찍기" }));
    await act(async () => void jest.advanceTimersByTime(500));
    expect(mockRouter.push).toHaveBeenCalledWith("/chat/photo-camera-denied");
  });

  it("사진 찍기를 취소하면 아무 일 없다", async () => {
    const { app } = await renderChatHarness(<PhotoSourceContainer />);
    await fireEvent.press(screen.getByRole("button", { name: "사진 찍기" }));
    await act(async () => void jest.advanceTimersByTime(500));
    expect(app.photos.capture).toHaveBeenCalled();
    expect(usePhotoTrayStore.getState().items).toHaveLength(0);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("시트 글은 시안 그대로", async () => {
    await renderChatHarness(<PhotoSourceContainer />);
    expect(screen.getByText("사진 보내기")).toBeTruthy();
    expect(screen.getByText("한 번에 4장까지 보낼 수 있어요. 위치 정보는 지우고 보내요.")).toBeTruthy();
  });

  it("카메라 꺼짐 시트: 설정 열기는 설정을 열고 닫는다, 앨범에서 고르기는 앨범으로 (카메라를 자동으로 열지 않는다)", async () => {
    const { app } = await renderChatHarness(<PhotoCameraDeniedContainer />);
    expect(screen.getByText("카메라를 쓸 수 없어요")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "설정 열기" }));
    expect(app.push.openSettings).toHaveBeenCalled();
    expect(mockRouter.back).toHaveBeenCalled();
    app.photos.pick.mockResolvedValue(Object.assign([file(1)], { tooLarge: 0 }));
    await fireEvent.press(screen.getByRole("button", { name: "앨범에서 고르기" }));
    await act(async () => void jest.advanceTimersByTime(500));
    expect(app.photos.pick).toHaveBeenCalledWith(4);
    expect(app.photos.capture).not.toHaveBeenCalled();
  });
});

describe("크게 보기", () => {
  it("그 말의 사진을 누른 칸부터, 한 번 닫기", async () => {
    // 크게 보기는 대화 탭이 읽어 둔 캐시를 본다 (탭은 그대로 아래에 있다)
    await renderChatHarness(<><ChatThreadContainer /><PhotoViewerContainer messageId="e01" index={1} /></>, {
      history: [item("e01", { type: "user", text: "셋", photos: [1, 2, 3].map((n) => ({ id: "p" + String(n), w: 800, h: 600, url: "https://img.test/" + String(n) })) })],
    });
    await waitFor(() => expect(screen.getByTestId("photo-viewer")).toBeTruthy());
    expect(screen.getByTestId("photo-viewer-counter").props.children).toBe("2 / 3");
    await fireEvent.press(screen.getByRole("button", { name: "닫기" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });
});

describe("일정 카드 출처 줄 (PhotoToCalendar)", () => {
  const card: WriteCard = {
    writeId: "w1",
    consentToken: "wtok1",
    expiresAtMs: 4102444800000,
    service: { id: "google-calendar", icon: "calendar", label: "구글 캘린더에 만들기" },
    action: "create_event",
    say: "일정 만들까용?",
    fields: [{ label: "제목", value: "팀 송년회" }],
    foot: "내 구글 캘린더에 들어가요",
  };
  const history = (source?: "photo") => [item("e01", { type: "user", text: "이거 캘린더에 넣어 줘" }), item("e02", { type: "write_card", card: { ...card, ...(source ? { source } : {}) } } as StoredChatEvent)];

  it("source가 photo인 카드에만 출처 줄", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: history("photo") });
    await waitFor(() => expect(screen.getByText("사진에서 읽었어요. 날짜와 시간이 맞는지 봐 주세요.")).toBeTruthy());
  });

  it("source가 없으면 출처 줄이 없다", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: history() });
    await waitFor(() => expect(screen.getByText("일정 만들까용?")).toBeTruthy());
    expect(screen.queryByText("사진에서 읽었어요. 날짜와 시간이 맞는지 봐 주세요.")).toBeNull();
  });
});
