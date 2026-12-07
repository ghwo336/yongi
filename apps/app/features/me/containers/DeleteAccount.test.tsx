import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { ME } from "../../../testing/chat";
import type { MockHandler } from "../../../testing/mock-api";
import { emitRemove, mockRouter, pressAndroidBack, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { SignContainer } from "../../sign/containers/SignContainer";
import { useSignStore } from "../../sign/sign-store";
import { DeleteAccountContainer } from "./DeleteAccountContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(() => {
  resetRouter();
  useSignStore.setState({ current: undefined });
  useOnlineStore.setState({ online: true });
});

const step = { sign: { mode: "request", requestId: "del-1", title: "계정 지우기", expiresAtMs: Date.now() + 600000 }, summary: [{ label: "하는 일", value: "체인 멈춤" }] };

function SignHost() {
  const current = useSignStore((store) => store.current);
  return current ? <SignContainer /> : null;
}
function Screen() {
  return (
    <>
      <DeleteAccountContainer />
      <SignHost />
    </>
  );
}

async function renderIt(handlers: Record<string, MockHandler> = {}) {
  const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, ...handlers } });
  const view = await renderWithApp(<Screen />, app, { me: ME });
  return { app, ...view };
}

describe("계정 지우기 (DeleteAccount)", () => {
  it("보드 글: 지워지는 것, 남는 것, 지갑 글, 두 버튼 (확인 창 없음)", async () => {
    await renderIt();
    for (const text of ["지워지는 것", "대화, 심부름 내역, 연결된 서비스, 알림 설정", "남는 것", "파우치 지갑과 그 안의 돈은 그대로예요."]) expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getByText("마루 체인에 남은 결제 기록\n(누구도 지울 수 없어요)")).toBeTruthy();
    expect(screen.getByRole("button", { name: "계정 지우기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "그만둘래" })).toBeTruthy();
  });

  it("계정 지우기 → prepare → 서명 화면 → DELETE /me { result } → 세션 지움 → Start로 replace", async () => {
    const { app, queryClient } = await renderIt({ "POST /api/me/delete/prepare": { body: step }, "DELETE /api/me": { status: 204 } });
    await app.session.set("tok");
    await fireEvent.press(screen.getByRole("button", { name: "계정 지우기" }));
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/sign"));
    await waitFor(() => expect(app.mockApi.count("DELETE /api/me")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "DELETE /api/me")?.body).toEqual({ result: { resultHandle: "mock-result:del-1" } });
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/start"));
    expect(app.session.get()).toBeNull();
    expect(queryClient.getQueryData(["me"])).toBeUndefined();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("서명을 취소하면 이 화면으로 돌아오고 아무것도 지우지 않는다", async () => {
    const { app } = await renderIt({ "POST /api/me/delete/prepare": { body: step } });
    app.pouchi.queueSign("cancelled");
    await fireEvent.press(screen.getByRole("button", { name: "계정 지우기" }));
    await waitFor(() => expect(app.pouchi.calls.sign).toHaveLength(1));
    await waitFor(() => expect(useSignStore.getState().current).toBeUndefined());
    expect(app.mockApi.count("DELETE /api/me")).toBe(0);
    expect(mockRouter.replace).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.getByRole("button", { name: "계정 지우기" })).not.toBeDisabled());
  });

  it("진행 중 심부름이 있어 거절되면 화면 그대로 (서명 화면을 열지 않는다)", async () => {
    const { app } = await renderIt({ "POST /api/me/delete/prepare": { status: 409, body: { error: { code: "ACCOUNT_HAS_RUNNING_ERRAND", message: "x" } } } });
    await fireEvent.press(screen.getByRole("button", { name: "계정 지우기" }));
    await waitFor(() => expect(app.mockApi.count("POST /api/me/delete/prepare")).toBe(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "계정 지우기" })).not.toBeDisabled());
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(screen.getByText("아직 끝나지 않은 심부름이 있어요. 끝난 뒤에 지울 수 있어요.")).toBeTruthy();
  });

  it("그만둘래와 쓸기는 한 번씩 닫는다. 끊김이면 지우기는 비활성", async () => {
    await renderIt();
    await fireEvent.press(screen.getByRole("button", { name: "그만둘래" }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("쓸기로 한 번 닫는다", async () => {
    await renderIt();
    await act(async () => void emitRemove("GO_BACK"));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("끊김이면 계정 지우기는 비활성", async () => {
    useOnlineStore.setState({ online: false });
    await renderIt();
    await waitFor(() => expect(screen.getByRole("button", { name: "계정 지우기" })).toBeDisabled());
  });
});

describe("계정 지우기: 결과를 쥐고 뒤로 (delete-account.md)", () => {
  it("응답을 못 받은 채 뒤로: 같은 키로 다시 묻고, 지워졌으면 Start로 replace (쌓인 화면 버림)", async () => {
    let attempts = 0;
    const { app } = await renderIt({
      "POST /api/me/delete/prepare": { body: step },
      "DELETE /api/me": () => {
        attempts += 1;
        if (attempts <= 2) throw new TypeError("network lost"); // 한 번 누름의 두 번(처음과 같은 키로 다시 묻기)이 다 끊긴다
        return { status: 204 };
      },
    });
    await fireEvent.press(screen.getByRole("button", { name: "계정 지우기" }));
    await waitFor(() => expect(attempts).toBe(2));
    await waitFor(() => expect(screen.getByRole("button", { name: "파우치 다시 열기" })).not.toBeDisabled());
    await act(async () => void emitRemove("GO_BACK"));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/start"));
    expect(app.mockApi.count("DELETE /api/me")).toBe(3); // 누름 하나는 두 번까지, 뒤로 가며 한 번 더 (같은 키)
  });

  it("다시 물었는데 실패하면 지우기 화면으로 돌아온다 (Start로 가지 않는다)", async () => {
    const { app } = await renderIt({
      "POST /api/me/delete/prepare": { body: step },
      "DELETE /api/me": () => {
        throw new TypeError("network lost");
      },
    });
    await fireEvent.press(screen.getByRole("button", { name: "계정 지우기" }));
    await waitFor(() => expect(app.mockApi.count("DELETE /api/me")).toBe(2)); // 누름 하나에 두 번까지만 (세 번째 자동 재시도 없음)
    await waitFor(() => expect(screen.getByRole("button", { name: "파우치 다시 열기" })).not.toBeDisabled());
    await act(async () => pressAndroidBack()); // 맨 위 화면(서명)만 받는다
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});
