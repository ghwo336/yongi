import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { meReply } from "../../../testing/mock-api";
import { mockRouter, resetRouter } from "../../../testing/router";
import { WakeContainer } from "./WakeContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(resetRouter);

const STEPS = ["꽃용이 신분증 만들기", "한 번에 쓸 돈 정하기 (50,000원)", "심부름 길 열기"];
const baseMe = () => meReply({ verified: true, species: "flower", yongiName: "꽃용이" });
const signStep = (id: string) => ({ sign: { mode: "request", requestId: id, title: "깨우기", expiresAtMs: 1 }, summary: [] });
const doneAgent = { awake: true, wakeSteps: STEPS.map((label, i) => ({ id: (["register", "transferLimit", "enroll"] as const)[i] ?? "register", label, state: "done" as const })) };

async function renderWake() {
  const me = baseMe();
  const app = createTestApp({
    handlers: {
      "GET /api/me": { body: me },
      "POST /api/agent/wake/prepare": { body: signStep("req-1") },
      "POST /api/agent/wake/complete": { body: { agent: doneAgent } },
      "PATCH /api/me": { body: { user: { ...me.user, wakeDeferred: true } } },
    },
  });
  const view = await renderWithApp(<WakeContainer />, app, { me });
  await act(async () => undefined);
  return { app, ...view };
}

describe("WakeContainer", () => {
  it("Wake 보드: 이름 틀(목적격, 주격), 단계 글, 버튼 둘", async () => {
    await renderWake();
    expect(screen.getByText("꽃용이를 깨워 주세요")).toBeTruthy();
    expect(screen.getByText(/꽃용이가 심부름을 다닐 수 있어요/)).toBeTruthy();
    for (const label of STEPS) expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByRole("button", { name: "파우치로 깨우기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "나중에" })).toBeTruthy();
  });

  it("파우치로 깨우기: prepare, 서명 창, complete 뒤 다 깼으면 대화 탭으로 replace", async () => {
    const { app } = await renderWake();
    await fireEvent.press(screen.getByRole("button", { name: "파우치로 깨우기" }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/"));
    expect(app.pouchi.calls.sign).toEqual([{ requestId: "req-1", title: "깨우기" }]);
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/agent/wake/complete")?.body).toEqual({ result: { resultHandle: "mock-result-req-1" } });
  });

  it("진행 중에는 Waking 모양(상태 글, 버튼 없음), 단계 표시는 서버 상태대로", async () => {
    const { app } = await renderWake();
    let release: () => void = () => undefined;
    app.pouchi.queueSign("cancelled");
    app.mockApi.on("POST /api/agent/wake/prepare", () => new Promise((resolve) => (release = () => resolve({ body: signStep("r") }))));
    await fireEvent.press(screen.getByRole("button", { name: "파우치로 깨우기" }));
    expect(screen.getByText("파우치에서 승인하고 있어요")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "파우치로 깨우기" })).toBeNull();
    expect(screen.queryByRole("button", { name: "나중에" })).toBeNull();
    await act(async () => release());
    await waitFor(() => expect(screen.getByRole("button", { name: "파우치로 깨우기" })).toBeTruthy());
  });

  it("서명을 취소하면 complete 없이 Wake 모양으로 돌아오고, 자동으로 다시 열지 않는다", async () => {
    const { app } = await renderWake();
    app.pouchi.queueSign("cancelled");
    await fireEvent.press(screen.getByRole("button", { name: "파우치로 깨우기" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "파우치로 깨우기" })).toBeTruthy());
    expect(app.mockApi.count("POST /api/agent/wake/complete")).toBe(0);
    expect(app.pouchi.calls.sign).toHaveLength(1);
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("complete가 실패하면 Wake 모양으로 돌아온다 (다시 누르면 서버가 남은 단계만 준다)", async () => {
    const { app } = await renderWake();
    app.mockApi.on("POST /api/agent/wake/complete", { status: 500, body: { error: { code: "INTERNAL", message: "x" } } });
    await fireEvent.press(screen.getByRole("button", { name: "파우치로 깨우기" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/agent/wake/complete")).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "파우치로 깨우기" })).toBeTruthy());
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("단계가 남으면 이어서 prepare, 서명, complete (응답마다 단계 표시가 바뀐다)", async () => {
    const { app } = await renderWake();
    const partial = { awake: false, wakeSteps: [{ id: "register" as const, label: STEPS[0] ?? "", state: "done" as const }, { id: "transferLimit" as const, label: STEPS[1] ?? "", state: "now" as const }] };
    let completes = 0;
    app.mockApi.on("POST /api/agent/wake/complete", () => ({ body: { agent: ++completes === 1 ? partial : doneAgent } }));
    await fireEvent.press(screen.getByRole("button", { name: "파우치로 깨우기" }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/"));
    expect(app.mockApi.count("POST /api/agent/wake/prepare")).toBe(2);
    expect(app.pouchi.calls.sign).toHaveLength(2);
  });

  it("나중에: wakeDeferred를 저장하고 대화 탭으로 replace", async () => {
    const { app } = await renderWake();
    await fireEvent.press(screen.getByRole("button", { name: "나중에" }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/"));
    expect(app.mockApi.requests.find((r) => r.key === "PATCH /api/me")?.body).toEqual({ wakeDeferred: true });
  });
});
