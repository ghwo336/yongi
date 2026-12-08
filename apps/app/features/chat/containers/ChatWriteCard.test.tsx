import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import type { StoredChatEvent, WriteCard } from "@yongi/shared";
import { renderChatHarness, item } from "../../../testing/chat";
import { resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { ChatThreadContainer } from "./ChatThreadContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

const card: WriteCard = {
  writeId: "w1",
  consentToken: "wtok1",
  expiresAtMs: 1,
  service: { id: "google-calendar", icon: "calendar", label: "구글 캘린더" },
  action: "create_event",
  say: "이 일정 만들까용?",
  fields: [
    { label: "제목", value: "웃기" },
    { label: "날짜", value: "12월 12일 (토) 하루종일" },
  ],
  foot: "구글 캘린더에 만들어요",
};
const result = (patch: Record<string, unknown>): StoredChatEvent =>
  ({ type: "write_result", result: { writeId: "w1", state: "sent", atMs: Date.now(), ...patch } }) as StoredChatEvent;
const history = (...more: StoredChatEvent[]) => [
  item("e01", { type: "user", text: "12월 12일에 하루종일 웃기 추가해줘" }),
  item("e02", { type: "write_card", card } as StoredChatEvent),
  ...more.map((event, i) => item(`e0${3 + i}`, event)),
];
const CONFIRM = "POST /api/writes/w1/confirm";

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
});

describe("쓰기 확인 카드 (WriteConfirm)", () => {
  it("글이 서버가 준 그대로 그려지고 버튼은 만들기, 고칠래", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: history() });
    await waitFor(() => expect(screen.getByText("이 일정 만들까용?")).toBeTruthy());
    for (const text of ["웃기", "12월 12일 (토) 하루종일", "구글 캘린더에 만들어요"]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByRole("button", { name: "만들기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "고칠래" })).toBeTruthy();
  });

  it("만들기: 토큰만 보내고, 보냄이면 카드는 씀", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: history(),
      handlers: { [CONFIRM]: { body: { writeId: "w1", state: "sent", atMs: Date.now() } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "만들기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "만들기" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "고칠래" })).toBeNull());
    expect(app.mockApi.count(CONFIRM)).toBe(1);
    expect(app.mockApi.requests.find((r) => r.key === CONFIRM)?.body).toEqual({ consentToken: "wtok1" });
  });

  it("고칠래: 서버에 거절을 알리고 카드는 씀", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: history(),
      handlers: { "POST /api/writes/w1/decline": { status: 204 } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "고칠래" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "고칠래" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "만들기" })).toBeNull());
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/writes/w1/decline")?.body).toEqual({ reason: "edit" });
  });

  it("끊김이면 서버를 부르는 버튼이 비활성", async () => {
    useOnlineStore.setState({ online: false });
    await renderChatHarness(<ChatThreadContainer />, { history: history() });
    await waitFor(() => expect(screen.getByRole("button", { name: "만들기" })).toBeTruthy());
    expect(screen.getByRole("button", { name: "만들기" }).props.accessibilityState?.disabled).toBe(true);
  });

  it("실패: 빨강 줄과 다시 만들기는 새 토큰, 같은 writeId로만 (자동 재시도 없음)", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: history(result({ state: "failed", errorText: "못 만들었어요.", consentToken: "wtok2" })),
      handlers: { [CONFIRM]: { body: { writeId: "w1", state: "sent", atMs: Date.now() } } },
    });
    await waitFor(() => expect(screen.getByText("못 만들었어요.")).toBeTruthy());
    expect(app.mockApi.count(CONFIRM)).toBe(0);
    await fireEvent.press(screen.getByRole("button", { name: "다시 만들기" }));
    await waitFor(() => expect(app.mockApi.count(CONFIRM)).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === CONFIRM)?.body).toEqual({ consentToken: "wtok2" });
  });

  it("새 토큰 없는 실패 응답이 와도 이미 받은 새 토큰은 지워지지 않는다 (다시 만들기가 남는다)", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: history(result({ state: "failed", errorText: "못 만들었어요.", consentToken: "wtok2" })),
      handlers: { [CONFIRM]: { body: { writeId: "w1", state: "failed", atMs: Date.now(), errorText: "못 만들었어요." } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 만들기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "다시 만들기" }));
    await waitFor(() => expect(app.mockApi.count(CONFIRM)).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "다시 만들기" }).props.accessibilityState?.busy).toBeFalsy());
    expect(screen.getByRole("button", { name: "다시 만들기" })).toBeTruthy();
    // 눌렀을 때 쓴 토큰은 새 토큰 그것
    expect(app.mockApi.requests.find((r) => r.key === CONFIRM)?.body).toEqual({ consentToken: "wtok2" });
  });

  it("결과 모름: 실패로 단정하지 않고 확인 안내와 두 버튼", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: history(result({ state: "unknown", consentToken: "wtok3" })) });
    await waitFor(() => expect(screen.getByText(/확인하지 못했어요/)).toBeTruthy());
    expect(screen.getByRole("button", { name: "다시 만들기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "알겠어" })).toBeTruthy();
  });

  it("보냄 기록이면 카드는 쓴 모양이고 버튼이 없다", async () => {
    await renderChatHarness(<ChatThreadContainer />, { history: history(result({ state: "sent" })) });
    await waitFor(() => expect(screen.getByText(/만들었어요/)).toBeTruthy());
    expect(screen.queryByRole("button", { name: "만들기" })).toBeNull();
  });

  it("서버가 만료로 답하면 지남 모양", async () => {
    await renderChatHarness(<ChatThreadContainer />, {
      history: history(),
      handlers: { [CONFIRM]: { status: 410, body: { error: { code: "CONSENT_EXPIRED", message: "x" } } } },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "만들기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "만들기" }));
    await waitFor(() => expect(screen.getByText("시간이 지나 만들지 않았어요")).toBeTruthy());
  });

  it("응답을 못 받으면 같은 토큰으로 한 번만 다시 묻는다", async () => {
    let attempts = 0;
    const { app } = await renderChatHarness(<ChatThreadContainer />, {
      history: history(),
      handlers: {
        [CONFIRM]: () => {
          attempts += 1;
          if (attempts === 1) throw new TypeError("network lost");
          return { body: { writeId: "w1", state: "sent", atMs: Date.now() } };
        },
      },
    });
    await waitFor(() => expect(screen.getByRole("button", { name: "만들기" })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: "만들기" }));
    await waitFor(() => expect(attempts).toBe(2));
    const bodies = app.mockApi.requests.filter((r) => r.key === CONFIRM).map((r) => r.body);
    expect(bodies).toEqual([{ consentToken: "wtok1" }, { consentToken: "wtok1" }]);
  });
});

describe("연결 카드 (권한 더 주기)", () => {
  const connect = (patch = {}) =>
    item("e02", {
      type: "connect_card",
      card: { cardId: "c1", reason: "scope", serviceId: "google-calendar", say: "일정을 만들려면 권한이 더 필요해용.", lines: [{ label: "더 받는 권한", value: "일정 만들기" }], primaryLabel: "권한 더 주기", secondaryLabel: "다음에", level: "read_write", ...patch },
    } as StoredChatEvent);

  it("글이 서버가 준 그대로 그려지고 다음에는 서버를 부르지 않고 접는다", async () => {
    const { app } = await renderChatHarness(<ChatThreadContainer />, { history: [item("e01", { type: "user", text: "추가해줘" }), connect()] });
    await waitFor(() => expect(screen.getByText("일정을 만들려면 권한이 더 필요해용.")).toBeTruthy());
    expect(screen.getByText("일정 만들기")).toBeTruthy();
    expect(screen.getByRole("button", { name: "권한 더 주기" })).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "다음에" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "권한 더 주기" })).toBeNull());
    expect(app.mockApi.requests.filter((r) => r.key.startsWith("POST")).length).toBe(0);
  });
});
