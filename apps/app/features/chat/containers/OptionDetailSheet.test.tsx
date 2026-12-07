import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { ConfirmCard, OptionDetail, StoredChatEvent } from "@yongi/shared";
import { renderChatHarness, item } from "../../../testing/chat";
import { mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { ChatThreadContainer } from "./ChatThreadContainer";
import { OptionDetailSheetContainer } from "./OptionDetailSheetContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
});

const optionsCard: ConfirmCard = {
  errandId: "e1",
  action: "none",
  variant: "suggest",
  say: "어디로 할까용?",
  lines: [],
  notes: [],
  options: [
    { id: "s1", title: "강남 화로", button: { label: "강남 화로", action: { do: "pick", optionId: "s1", text: "강남 화로로 해 줘" } } },
    { id: "t1", train: { dep: { time: "09:00", station: "서울" }, arr: { time: "11:40", station: "부산" }, trainType: "KTX" }, button: { label: "서울 09:00 출발", action: { do: "pick", optionId: "t1", text: "09:00 열차로 해 줘" } } },
  ],
};
const events: StoredChatEvent[] = [{ type: "confirm_card", card: optionsCard }];
const history = [item("e00", { type: "user", text: "시킴" }), ...events.map((event, index) => item("e0" + String(index + 1), event))];
/** 대화 목록이 카드를 그린 뒤 카드 키를 안다 (시트의 `cardKey` 값은 줄을 눌렀을 때의 값). 목록과 시트를 같이 그려 대화 상태를 공유한다 */
const CARD_KEY = "e01";

/** 시트가 앞에 있으면(accessibilityViewIsModal) 뒤 대화는 접근성 트리에서 빠진다: 대화 쪽을 볼 때는 숨은 것도 찾는다 */
const HIDDEN = { includeHiddenElements: true } as const;

const reserve: OptionDetail = {
  kind: "reserve",
  title: "강남 화로",
  sub: "강남역 근처",
  rows: [
    { label: "보증금", value: "20,000원", tone: "strong" },
    { label: "취소", value: "방문 24시간 전까지 취소하면 보증금을 돌려받아요", tone: "strong" },
  ],
  button: { label: "이 가게로 정하기", action: { do: "pick", optionId: "s1", text: "강남 화로로 해 줘" } },
};
const slotBtn = (slot: string, clock: string) => ({ label: clock + "로 예약하기", action: { do: "pick" as const, optionId: "s1", text: "강남 화로 " + clock + "로 해 줘", slot } });
const reserveSlots: OptionDetail = {
  ...reserve,
  slotsLabel: "금요일 빈 시간",
  slots: [
    { id: "19:00", label: "7:00", button: slotBtn("19:00", "7:00") },
    { id: "19:30", label: "7:30", button: slotBtn("19:30", "7:30") },
  ],
  chosen: "19:00",
};
const pickBtn = (seatClass: string, label: string) => ({ label, action: { do: "pick" as const, optionId: "t1", text: "09:00 열차 " + seatClass + "로 해 줘", seatClass } });
const train: OptionDetail = {
  kind: "train",
  title: "KTX",
  sub: "수요일 09:00 → 11:40",
  rows: [{ label: "소요", value: "2시간 40분", tone: "strong" }],
  choices: [
    { id: "일반실", label: "일반실", price: "50,000원", available: true, button: pickBtn("일반실", "일반실로 정하기 · 50,000원") },
    { id: "특실", label: "특실", price: "70,000원", available: true, button: pickBtn("특실", "특실로 정하기 · 70,000원") },
    { id: "우등실", label: "우등실", price: "90,000원", note: "매진", available: false, button: pickBtn("우등실", "우등실로 정하기 · 90,000원") },
  ],
  chosen: "일반실",
};
const answered = { body: { errand: { id: "e1", kind: "reservation", status: "running", icon: "reserve", title: "t", sub: "s", statusTag: { label: "하는 중", tone: "accent" }, struck: false, dayLabel: "오늘" } } };

function Both({ optionId, label }: { optionId: string; label: string }) {
  return (
    <>
      <ChatThreadContainer />
      <OptionDetailSheetContainer errandId="e1" optionId={optionId} cardKey={CARD_KEY} label={label} />
    </>
  );
}

describe("후보 세부 시트 (ReserveDetail, TrainDetail, DR-63)", () => {
  it("식당: 서버 글 그대로(위치, 빈 시간, 보증금, 취소) 그리고, 버튼은 pick 한 번. 보내면 말풍선과 answer { optionId }, 닫힌다 (진동 없음, 시트는 결제하지 않는다)", async () => {
    const { app } = await renderChatHarness(<Both optionId="s1" label="강남 화로" />, {
      history,
      handlers: { "GET /api/errands/e1/options/s1": { body: reserve }, "POST /api/errands/e1/answer": answered },
    });
    await waitFor(() => expect(screen.getByText("이 가게로 정하기")).toBeTruthy());
    for (const text of ["강남역 근처", "보증금", "20,000원", "취소", "방문 24시간 전까지 취소하면 보증금을 돌려받아요"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole("header", { name: "강남 화로" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "이 가게로 정하기" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/answer")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/errands/e1/answer")?.body).toEqual({ optionId: "s1" });
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText("강남 화로로 해 줘", HIDDEN)).toBeTruthy());
    expect(app.haptics.impactLight).not.toHaveBeenCalled();
    expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(0);
  });

  it("열차: 등급은 라디오(처음은 서버가 정한 일반실), 고른 등급의 버튼 글이 바뀌고 answer에 seatClass가 실린다. 매진 등급은 고를 수 없다", async () => {
    const { app } = await renderChatHarness(<Both optionId="t1" label="서울 09:00 출발" />, {
      history,
      handlers: { "GET /api/errands/e1/options/t1": { body: train }, "POST /api/errands/e1/answer": answered },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "일반실로 정하기 · 50,000원" })).toBeTruthy());
    expect(screen.getByRole("radio", { name: "일반실, 50,000원" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "특실, 70,000원" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "우등실, 90,000원, 매진" })).toBeDisabled();
    expect(screen.getByText("2시간 40분")).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "우등실, 90,000원, 매진" }));
    expect(screen.getByRole("button", { name: "일반실로 정하기 · 50,000원" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("radio", { name: "특실, 70,000원" }));
    expect(screen.getByRole("radio", { name: "특실, 70,000원" })).toBeChecked();
    await fireEvent.press(screen.getByRole("button", { name: "특실로 정하기 · 70,000원" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/answer")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/errands/e1/answer")?.body).toEqual({ optionId: "t1", seatClass: "특실" });
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText("09:00 열차 특실로 해 줘", HIDDEN)).toBeTruthy());
  });

  it("보내기가 실패하면 시트는 그대로 열려 있고 busy만 풀린다. 다시 누르면 말풍선은 하나 (자동으로 다시 하지 않는다)", async () => {
    let attempts = 0;
    await renderChatHarness(<Both optionId="s1" label="강남 화로" />, {
      history,
      handlers: {
        "GET /api/errands/e1/options/s1": { body: reserve },
        "POST /api/errands/e1/answer": () => (++attempts === 1 ? { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } : answered),
      },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "이 가게로 정하기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "이 가게로 정하기" }));
    await waitFor(() => expect(attempts).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "이 가게로 정하기" })).not.toBeDisabled());
    expect(mockRouter.back).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getAllByText("강남 화로로 해 줘", HIDDEN)).toHaveLength(1));
    await fireEvent.press(screen.getByRole("button", { name: "이 가게로 정하기" }));
    await waitFor(() => expect(attempts).toBe(2));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(screen.getAllByText("강남 화로로 해 줘", HIDDEN)).toHaveLength(1);
  });

  it("열차: 고른 등급 보내기가 실패하면 시트는 글을 다시 읽고(매진이 보인다), 다른 등급으로 다시 보내면 새 말풍선과 새 글이 간다", async () => {
    let gets = 0;
    let posts = 0;
    const soldOut: OptionDetail = train.kind === "train" ? { ...train, choices: train.choices.map((c) => (c.id === "특실" ? { ...c, available: false, note: "매진" } : c)) } : train;
    const { app } = await renderChatHarness(<Both optionId="t1" label="서울 09:00 출발" />, {
      history,
      handlers: {
        "GET /api/errands/e1/options/t1": () => ({ body: ++gets === 1 ? train : soldOut }),
        "POST /api/errands/e1/answer": () => (++posts === 1 ? { status: 409, body: { error: { code: "OFFER_SOLD_OUT", message: "x" } } } : answered),
      },
    });
    await waitFor(() => expect(screen.getByRole("radio", { name: "특실, 70,000원" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("radio", { name: "특실, 70,000원" }));
    await fireEvent.press(screen.getByRole("button", { name: "특실로 정하기 · 70,000원" }));
    await waitFor(() => expect(posts).toBe(1));
    await waitFor(() => expect(screen.getByRole("radio", { name: "특실, 70,000원, 매진" })).toBeDisabled());
    expect(mockRouter.back).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "일반실로 정하기 · 50,000원" }));
    await waitFor(() => expect(posts).toBe(2));
    expect(app.mockApi.requests.filter((r) => r.key === "POST /api/errands/e1/answer").map((r) => r.body)).toEqual([{ optionId: "t1", seatClass: "특실" }, { optionId: "t1", seatClass: "일반실" }]);
    await waitFor(() => expect(screen.getByText("09:00 열차 일반실로 해 줘", HIDDEN)).toBeTruthy());
    expect(screen.getByText("09:00 열차 특실로 해 줘", HIDDEN)).toBeTruthy();
  });

  it("식당 시간대: 알약이 라디오(처음은 서버가 정한 시간), 고른 시간의 버튼 글이 바뀌고 answer에 slot이 실린다. 말풍선은 시간마다 따로", async () => {
    const { app } = await renderChatHarness(<Both optionId="s1" label="강남 화로" />, {
      history,
      handlers: { "GET /api/errands/e1/options/s1": { body: reserveSlots }, "POST /api/errands/e1/answer": answered },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "7:00로 예약하기" })).toBeTruthy());
    expect(screen.getByText("금요일 빈 시간")).toBeTruthy();
    expect(screen.getByRole("radio", { name: "7:00" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "7:30" })).not.toBeChecked();
    expect(screen.queryByRole("button", { name: "이 가게로 정하기" })).toBeNull();
    await fireEvent.press(screen.getByRole("radio", { name: "7:30" }));
    expect(screen.getByRole("radio", { name: "7:30" })).toBeChecked();
    await fireEvent.press(screen.getByRole("button", { name: "7:30로 예약하기" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/errands/e1/answer")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/errands/e1/answer")?.body).toEqual({ optionId: "s1", slot: "19:30" });
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText("강남 화로 7:30로 해 줘", HIDDEN)).toBeTruthy());
    expect(app.mockApi.count("POST /api/errands/e1/confirm")).toBe(0);
  });

  it("식당 시간대: 고르는 때 그 시간이 없어졌다는 거절(409)이면 시트는 글을 다시 읽고(그 시간이 빠진다), 다른 시간으로 다시 보내면 새 말풍선과 새 글이 간다", async () => {
    let gets = 0;
    let posts = 0;
    const gone: OptionDetail = reserveSlots.kind === "reserve" ? { ...reserveSlots, slots: (reserveSlots.slots ?? []).slice(1), chosen: "19:30" } : reserveSlots;
    const { app } = await renderChatHarness(<Both optionId="s1" label="강남 화로" />, {
      history,
      handlers: {
        "GET /api/errands/e1/options/s1": () => ({ body: ++gets === 1 ? reserveSlots : gone }),
        "POST /api/errands/e1/answer": () => (++posts === 1 ? { status: 409, body: { error: { code: "OFFER_SOLD_OUT", message: "x" } } } : answered),
      },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "7:00로 예약하기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "7:00로 예약하기" }));
    await waitFor(() => expect(posts).toBe(1));
    await waitFor(() => expect(screen.queryByRole("radio", { name: "7:00" })).toBeNull());
    expect(mockRouter.back).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole("button", { name: "7:30로 예약하기" }));
    await waitFor(() => expect(posts).toBe(2));
    expect(app.mockApi.requests.filter((r) => r.key === "POST /api/errands/e1/answer").map((r) => r.body)).toEqual([{ optionId: "s1", slot: "19:00" }, { optionId: "s1", slot: "19:30" }]);
    await waitFor(() => expect(screen.getByText("강남 화로 7:30로 해 줘", HIDDEN)).toBeTruthy());
  });

  it("글을 받기 전은 점과 \"불러오는 중\", 못 받으면 \"못 불러왔어요\"와 \"다시 시도\" (버튼 없음). 다시 시도는 사람이 누를 때만, 받으면 글이 나온다", async () => {
    let gets = 0;
    await renderChatHarness(<Both optionId="s1" label="강남 화로" />, {
      history,
      handlers: { "GET /api/errands/e1/options/s1": () => (++gets === 1 ? { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } : { body: reserve }) },
    });
    await waitFor(() => expect(screen.getByText("못 불러왔어요")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "이 가게로 정하기" })).toBeNull();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(gets).toBe(1);
    await fireEvent.press(screen.getByRole("button", { name: "다시 시도" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "이 가게로 정하기" })).toBeTruthy());
    expect(gets).toBe(2);
  });

  it("글을 기다리는 동안(300ms 넘게)은 점과 \"불러오는 중\"", async () => {
    await renderChatHarness(<Both optionId="s1" label="강남 화로" />, {
      history,
      handlers: { "GET /api/errands/e1/options/s1": async () => { await new Promise((resolve) => setTimeout(resolve, 600)); return { body: reserve }; } },
    });
    await waitFor(() => expect(screen.getByTestId("sheet-loading")).toBeTruthy());
    await waitFor(() => expect(screen.getByRole("button", { name: "이 가게로 정하기" })).toBeTruthy());
    expect(screen.queryByTestId("sheet-loading")).toBeNull();
  });

  it("끊김이면 버튼이 비활성", async () => {
    useOnlineStore.setState({ online: false });
    await renderChatHarness(<Both optionId="s1" label="강남 화로" />, { history, handlers: { "GET /api/errands/e1/options/s1": { body: reserve } } });
    await waitFor(() => expect(screen.getByRole("button", { name: "이 가게로 정하기" })).toBeDisabled());
  });
});
