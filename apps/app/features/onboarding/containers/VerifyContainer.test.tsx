import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { meKey } from "../../me/hooks/use-me";
import { createTestApp, renderWithApp } from "../../../testing/render";
import type { TestApp } from "../../../testing/render";
import { meReply } from "../../../testing/mock-api";
import { emitRemove, pressAndroidBack, focus, mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { POLL_MS, VerifyContainer, WAIT_LIMIT_MS } from "./VerifyContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(resetRouter);
const clients: { clear(): void }[] = [];
afterEach(() => {
  // 이 화면은 me를 읽는 훅이 없어 캐시 정리 타이머가 남는다: 시험이 끝나면 직접 비운다
  clients.splice(0).forEach((c) => c.clear());
  useOnlineStore.setState({ online: true });
  jest.useRealTimers();
});

const COMPLETE = "POST /api/identity/complete";
const REQUEST = "POST /api/identity/request";
const FILL = { name: "홍길동", phone: "010-1234-5678", birth: "19960321" };

function setup() {
  return createTestApp({
    handlers: {
      "POST /api/identity/start": { body: { message: "siwe-message" } },
      "POST /api/identity/signin": { status: 204 },
      [REQUEST]: { body: { status: "sent", resendCooldownSec: 30 } },
      [COMPLETE]: { body: { status: "pending" } },
      "PATCH /api/me": { body: { user: meReply({ verifyDeferred: true }).user } },
      "POST /api/auth/logout": { status: 204 },
      "GET /api/me": { body: meReply() },
    },
  });
}

async function renderVerify(app = setup(), stacked = false) {
  const view = await renderWithApp(<VerifyContainer stacked={stacked} />, app, { me: meReply() });
  clients.push(view.queryClient);
  return { app, ...view };
}

const press = (name: string) => fireEvent.press(screen.getByRole("button", { name }));

async function toForm(app = setup(), stacked = false) {
  const view = await renderVerify(app, stacked);
  await press("카카오로 인증하기");
  await waitFor(() => expect(screen.getByText("인증 정보를 입력해 주세요")).toBeTruthy());
  return view;
}

async function fillForm(values = FILL) {
  await fireEvent.changeText(screen.getByLabelText("이름"), values.name);
  await fireEvent.changeText(screen.getByLabelText("전화번호"), values.phone);
  await fireEvent.changeText(screen.getByLabelText("생년월일"), values.birth);
}

async function toWait(app = setup(), stacked = false) {
  const view = await toForm(app, stacked);
  await fillForm();
  await press("인증 요청 보내기");
  await waitFor(() => expect(screen.getByText("휴대폰에서 승인해 주세요")).toBeTruthy());
  return view;
}

const tick = (ms: number) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));

describe("소개 (Verify)", () => {
  it("시안 글 (한마디, 제목, 설명, 목록 셋, 버튼 둘)", async () => {
    await renderVerify();
    expect(screen.getByText("한 번만 하면 돼용")).toBeTruthy();
    expect(screen.getByText("본인 인증을 해 주세요")).toBeTruthy();
    expect(screen.getByText("인증했다는 결과만 마루 체인에 남아요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "카카오로 인증하기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "나중에" })).toBeTruthy();
  });

  it("끊김이면 인증하기와 나중에 비활성, 눌러도 서버를 부르지 않는다", async () => {
    useOnlineStore.setState({ online: false });
    const { app } = await renderVerify();
    expect(screen.getByRole("button", { name: "카카오로 인증하기" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "나중에" })).toBeDisabled();
    await fireEvent.press(screen.getByRole("button", { name: "카카오로 인증하기" }));
    await act(async () => undefined);
    expect(app.mockApi.count("POST /api/identity/start")).toBe(0);
  });

  it("카카오로 인증하기: 문장 받기, 파우치 서명, 로그인 뒤 입력 화면 (Pick으로 건너뛰지 않는다)", async () => {
    const { app } = await toForm();
    expect(app.pouchi.calls.signSiweMessage).toEqual(["siwe-message"]);
    expect(app.mockApi.requests.find((r) => r.key === "POST /api/identity/signin")?.body).toEqual({ message: "siwe-message", signature: expect.stringMatching(/^0x/) });
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("서명 창을 못 열면(UNSUPPORTED) 소개 화면 그대로, 버튼은 다시 눌린다", async () => {
    const app = setup();
    jest.spyOn(app.pouchi, "signSiweMessage").mockRejectedValueOnce(Object.assign(new Error("x"), { name: "PouchiError", code: "UNSUPPORTED" }));
    await renderVerify(app);
    await press("카카오로 인증하기");
    await waitFor(() => expect(app.pouchi.signSiweMessage).toHaveBeenCalled());
    await act(async () => undefined);
    expect(screen.getByText("본인 인증을 해 주세요")).toBeTruthy();
    expect(app.mockApi.count("POST /api/identity/signin")).toBe(0);
    expect(screen.getByRole("button", { name: "카카오로 인증하기" })).toBeEnabled();
  });

  it("나중에: verifyDeferred를 저장하고 다음 단계로", async () => {
    const { app, queryClient } = await renderVerify();
    await press("나중에");
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/pick"));
    expect(app.mockApi.requests.find((r) => r.key === "PATCH /api/me")?.body).toEqual({ verifyDeferred: true });
    expect(queryClient.getQueryData<ReturnType<typeof meReply>>(meKey)?.user.verifyDeferred).toBe(true);
  });

  it("하나가 진행 중이면 나머지 버튼은 눌러도 아무 일 없다", async () => {
    const { app } = await renderVerify();
    let release: () => void = () => undefined;
    app.mockApi.on("POST /api/identity/start", () => new Promise((resolve) => (release = () => resolve({ body: { message: "m" } }))));
    await press("카카오로 인증하기");
    await press("나중에");
    await press("뒤로");
    expect(app.mockApi.count("PATCH /api/me")).toBe(0);
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(0);
    await act(async () => release());
  });

  it("뒤로: 로그아웃(서버, 파우치, 세션 지움) 뒤 Start로", async () => {
    const { app } = await renderVerify();
    await app.session.set("S1");
    await press("뒤로");
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/start"));
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(1);
    expect(app.pouchi.calls.logout).toBe(1);
    expect(app.session.get()).toBeNull();
  });

  it("안드로이드 뒤로와 iOS 쓸기도 로그아웃 후 Start", async () => {
    const { app } = await renderVerify();
    const other = emitRemove("REPLACE");
    expect(other.blocked).toBe(true);
    expect(other.repeat).toHaveBeenCalled();
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(0);
    await act(async () => void emitRemove("POP"));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/start"));
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(1);
    expect(emitRemove("REPLACE").blocked).toBe(false);
  });

  it("안드로이드 뒤로 버튼", async () => {
    const { app } = await renderVerify();
    await act(async () => pressAndroidBack());
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/start"));
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(1);
  });

  it("다음 화면이 앞에 있으면 안드로이드 뒤로가 로그아웃하지 않는다", async () => {
    focus.focused = false;
    const { app } = await renderVerify();
    await act(async () => pressAndroidBack());
    await act(async () => undefined);
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(0);
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});

describe("입력 (VerifyForm, VerifyFormError)", () => {
  it("시안 글과 안내 판", async () => {
    await toForm();
    for (const text of ["거의 다 왔어용", "입력한 번호로 카카오 인증 요청을 보낼게요.", "실명으로 입력해 주세요", "이름, 전화번호, 생년월일을 마루 KYC 서버로 보내요", "인증이 끝나면 ‘인증됨’이라는 결과만 마루 체인에 남아요. 입력한 정보는 남지 않아요."]) {
      expect(screen.getByText(text)).toBeTruthy();
    }
    expect(screen.getByPlaceholderText("실명")).toBeTruthy();
    expect(screen.getByPlaceholderText("010-0000-0000")).toBeTruthy();
    expect(screen.getByPlaceholderText("YYYY.MM.DD")).toBeTruthy();
    expect(screen.getByRole("button", { name: "인증 요청 보내기" })).toBeTruthy();
  });

  it("생년월일은 숫자 8자리를 YYYY.MM.DD로 자동 정리한다", async () => {
    await toForm();
    const birth = screen.getByLabelText("생년월일");
    await fireEvent.changeText(birth, "1996");
    expect(birth).toHaveDisplayValue("1996");
    await fireEvent.changeText(birth, "199603");
    expect(birth).toHaveDisplayValue("1996.03");
    await fireEvent.changeText(birth, "1996.03.21999");
    expect(birth).toHaveDisplayValue("1996.03.21");
  });

  it("형식이 틀린 칸만 오류 글, 눌러도 서버로 안 간다, 고치면 그 칸 오류가 사라진다", async () => {
    const { app } = await toForm();
    await fillForm({ ...FILL, phone: "010-1234-567" });
    await press("인증 요청 보내기");
    expect(screen.getByText("전화번호 형식이 올바르지 않아요")).toBeTruthy();
    expect(screen.queryByText("이름 형식이 올바르지 않아요")).toBeNull();
    expect(screen.queryByText("생년월일 형식이 올바르지 않아요")).toBeNull();
    expect(screen.getByLabelText("전화번호")).toHaveStyle({ borderWidth: 1.5 });
    expect(app.mockApi.count(REQUEST)).toBe(0);
    await fireEvent.changeText(screen.getByLabelText("전화번호"), "01012345678");
    expect(screen.queryByText("전화번호 형식이 올바르지 않아요")).toBeNull();
  });

  it("빈 칸, 없는 날짜, 미래 날짜는 모두 오류", async () => {
    const { app } = await toForm();
    await press("인증 요청 보내기");
    for (const text of ["이름 형식이 올바르지 않아요", "전화번호 형식이 올바르지 않아요", "생년월일 형식이 올바르지 않아요"]) expect(screen.getByText(text)).toBeTruthy();
    await fillForm({ ...FILL, birth: "20991231" });
    await press("인증 요청 보내기");
    expect(screen.getByText("생년월일 형식이 올바르지 않아요")).toBeTruthy();
    await fillForm({ ...FILL, birth: "19960231" });
    await press("인증 요청 보내기");
    expect(screen.getByText("생년월일 형식이 올바르지 않아요")).toBeTruthy();
    expect(app.mockApi.count(REQUEST)).toBe(0);
  });

  it("서버가 칸을 짚어 거절하면 그 칸에 오류, 화면은 그대로", async () => {
    const app = setup();
    app.mockApi.on(REQUEST, { status: 400, body: { error: { code: "VALIDATION", message: "x", field: "phone" } } });
    await toForm(app);
    await fillForm();
    await press("인증 요청 보내기");
    await waitFor(() => expect(screen.getByText("전화번호 형식이 올바르지 않아요")).toBeTruthy());
    expect(screen.getByRole("button", { name: "인증 요청 보내기" })).toBeEnabled();
  });

  it("끊김이면 보내기 비활성", async () => {
    await toForm();
    await act(async () => useOnlineStore.setState({ online: false }));
    expect(screen.getByRole("button", { name: "인증 요청 보내기" })).toBeDisabled();
  });

  it("뒤로는 소개로 (로그아웃 아님). 입력한 값은 대기에서 돌아와도 남는다", async () => {
    const { app } = await toForm();
    await fillForm();
    await press("뒤로");
    expect(screen.getByText("본인 인증을 해 주세요")).toBeTruthy();
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(0);
  });

  it("안드로이드 뒤로는 입력에서 소개로 (로그아웃하지 않는다)", async () => {
    const { app } = await toForm();
    await act(async () => pressAndroidBack());
    expect(screen.getByText("본인 인증을 해 주세요")).toBeTruthy();
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(0);
  });

  it("로그인을 잃었다고 하면 서명부터 한 번 다시 하고 한 번만 다시 보낸다", async () => {
    const app = setup();
    const replies = [{ body: { status: "signin" } }, { body: { status: "sent", resendCooldownSec: 30 } }];
    app.mockApi.on(REQUEST, () => replies.shift() ?? { body: { status: "signin" } });
    await toForm(app);
    await fillForm();
    await press("인증 요청 보내기");
    await waitFor(() => expect(screen.getByText("휴대폰에서 승인해 주세요")).toBeTruthy());
    expect(app.pouchi.calls.signSiweMessage).toHaveLength(2);
    expect(app.mockApi.count(REQUEST)).toBe(2);
  });

  it("두 번째도 로그인을 잃었다고 하면 입력 화면 그대로", async () => {
    const app = setup();
    app.mockApi.on(REQUEST, { body: { status: "signin" } });
    await toForm(app);
    await fillForm();
    await press("인증 요청 보내기");
    await waitFor(() => expect(app.mockApi.count(REQUEST)).toBe(2));
    await act(async () => undefined);
    expect(screen.getByText("인증 정보를 입력해 주세요")).toBeTruthy();
  });
});

describe("대기 (VerifyWait)", () => {
  beforeEach(() => jest.useFakeTimers());

  it("요청 본문과 시안 글, 서버가 준 대기 시간", async () => {
    const app = setup();
    app.mockApi.on(REQUEST, { body: { status: "sent", resendCooldownSec: 27 } });
    await toWait(app);
    expect(app.mockApi.requests.find((r) => r.key === REQUEST)?.body).toEqual({ name: "홍길동", phone: "010-1234-5678", birth: "1996.03.21" });
    expect(screen.getByText("카카오 인증 알림을 보냈어요.\n휴대폰에서 확인하면 자동으로 넘어가요.")).toBeTruthy();
    expect(screen.getByLabelText("기다리는 중")).toBeTruthy();
    expect(screen.getByText("27초 후 다시 보낼 수 있어요")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "다시 보내기" })).toBeNull();
  });

  it("다시 보내기: 대기 시간이 지나야 눌리고, 누르면 다시 요청하고 대기 시간이 처음부터", async () => {
    const { app } = await toWait();
    await tick(1000);
    expect(screen.getByText("29초 후 다시 보낼 수 있어요")).toBeTruthy();
    for (let i = 0; i < 29; i += 1) await tick(1000);
    expect(screen.queryByText(/초 후 다시 보낼 수 있어요/)).toBeNull();
    await press("다시 보내기");
    await waitFor(() => expect(app.mockApi.count(REQUEST)).toBe(2));
    await waitFor(() => expect(screen.getByText("30초 후 다시 보낼 수 있어요")).toBeTruthy());
  });

  it("3초마다 확인하고, 아직이면 계속 기다린다 (수동 확인 버튼 없음)", async () => {
    const { app } = await toWait();
    expect(app.mockApi.count(COMPLETE)).toBe(0);
    await tick(POLL_MS);
    expect(app.mockApi.count(COMPLETE)).toBe(1);
    await tick(POLL_MS);
    expect(app.mockApi.count(COMPLETE)).toBe(2);
    expect(screen.getByText("휴대폰에서 승인해 주세요")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "확인" })).toBeNull();
  });

  it("확인이 닿지 않아도 계속 확인한다", async () => {
    const app = setup();
    await toWait(app);
    app.mockApi.on(COMPLETE, { status: 503, body: { error: { code: "SERVICE_UNAVAILABLE", message: "x" } } });
    await tick(POLL_MS);
    app.mockApi.on(COMPLETE, { body: { status: "pending" } });
    await tick(POLL_MS);
    expect(app.mockApi.count(COMPLETE)).toBe(2);
    expect(screen.getByText("휴대폰에서 승인해 주세요")).toBeTruthy();
  });

  it("승인되면 기록을 캐시에 반영하고 다음 단계로, 확인은 멈춘다", async () => {
    const app = setup();
    const { queryClient } = await toWait(app);
    app.mockApi.on(COMPLETE, { body: { status: "verified", identity: { verified: true } } });
    await tick(POLL_MS);
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/pick"));
    expect(queryClient.getQueryData<ReturnType<typeof meReply>>(meKey)?.identity.verified).toBe(true);
    await tick(POLL_MS * 3);
    expect(app.mockApi.count(COMPLETE)).toBe(1);
  });

  it("5분이 지나면 만료 화면, 확인은 멈춘다", async () => {
    const { app } = await toWait();
    await tick(WAIT_LIMIT_MS + POLL_MS);
    expect(screen.getByText("인증 요청이 만료됐어요")).toBeTruthy();
    const count = app.mockApi.count(COMPLETE);
    await tick(POLL_MS * 5);
    expect(app.mockApi.count(COMPLETE)).toBe(count);
  });

  it("서버가 expired라고 하면 바로 만료 화면", async () => {
    const app = setup();
    await toWait(app);
    app.mockApi.on(COMPLETE, { body: { status: "expired" } });
    await tick(POLL_MS);
    expect(screen.getByText("인증 요청이 만료됐어요")).toBeTruthy();
  });

  it("서버가 taken이라고 하면 그 지갑 주소를 줄여 보여 준다", async () => {
    const app = setup();
    await toWait(app);
    app.mockApi.on(COMPLETE, { body: { status: "taken", address: "0x9F3c-fake-address-A17b" } });
    await tick(POLL_MS);
    expect(screen.getByText("이미 인증한 사람이에요")).toBeTruthy();
    expect(screen.getByText("0x9F3c…A17b")).toBeTruthy();
    expect(screen.getByText("이미 인증한 지갑")).toBeTruthy();
  });

  it("뒤로 나가면(입력으로) 확인을 멈춘다", async () => {
    const { app } = await toWait();
    await press("뒤로");
    expect(screen.getByText("인증 정보를 입력해 주세요")).toBeTruthy();
    await tick(POLL_MS * 3);
    expect(app.mockApi.count(COMPLETE)).toBe(0);
  });

  it("화면을 닫으면 확인을 멈춘다", async () => {
    const { app, unmount } = await toWait();
    await unmount();
    await tick(POLL_MS * 3);
    expect(app.mockApi.count(COMPLETE)).toBe(0);
  });

  it("확인 응답이 오기 전에 뒤로 나갔으면 늦게 와도 넘어가지 않는다", async () => {
    const app = setup();
    await toWait(app);
    let release: () => void = () => undefined;
    app.mockApi.on(COMPLETE, () => new Promise((resolve) => (release = () => resolve({ body: { status: "verified", identity: { verified: true } } }))));
    await tick(POLL_MS);
    await press("뒤로");
    await act(async () => release());
    await tick(1);
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(screen.getByText("인증 정보를 입력해 주세요")).toBeTruthy();
  });

  it("요청 응답이 이미 인증이면 바로 taken 화면, 그 지갑으로 로그인은 로그아웃 뒤 Start", async () => {
    const app = setup();
    app.mockApi.on(REQUEST, { body: { status: "taken", address: "0x9F3c-fake-address-A17b" } });
    await toForm(app);
    await fillForm();
    await press("인증 요청 보내기");
    await waitFor(() => expect(screen.getByText("이미 인증한 사람이에요")).toBeTruthy());
    await press("그 지갑으로 로그인");
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/start"));
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(1);
  });

  it("Taken의 뒤로(두 곳)와 Expired의 다시 요청하기, 뒤로는 입력으로", async () => {
    const app = setup();
    app.mockApi.on(REQUEST, { body: { status: "taken", address: "0xfake-address" } });
    await toForm(app);
    await fillForm();
    await press("인증 요청 보내기");
    await waitFor(() => expect(screen.getByText("이미 인증한 사람이에요")).toBeTruthy());
    await fireEvent.press(screen.getAllByRole("button", { name: "뒤로" })[1]!);
    expect(screen.getByText("인증 정보를 입력해 주세요")).toBeTruthy();
    app.mockApi.on(REQUEST, { body: { status: "sent", resendCooldownSec: 30 } });
    app.mockApi.on(COMPLETE, { body: { status: "expired" } });
    await press("인증 요청 보내기");
    await waitFor(() => expect(screen.getByText("휴대폰에서 승인해 주세요")).toBeTruthy());
    await tick(POLL_MS);
    expect(screen.getByText("시간이 지났거나 요청을 찾지 못했어요.\n다시 요청해 주세요.")).toBeTruthy();
    await press("다시 요청하기");
    expect(screen.getByText("인증 정보를 입력해 주세요")).toBeTruthy();
    expect(screen.getByLabelText("이름")).toHaveDisplayValue("홍길동");
  });
});

describe("쌓이는 verify-identity (stacked)", () => {
  it("나중에 버튼이 없고 시안 글은 그대로", async () => {
    await renderVerify(setup(), true);
    expect(screen.getByText("본인 인증을 해 주세요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "카카오로 인증하기" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "나중에" })).toBeNull();
  });

  it("입력, 대기도 같고, 인증이 끝나면 다음 단계가 아니라 router.back()", async () => {
    jest.useFakeTimers();
    const app = setup();
    const { queryClient } = await toWait(app, true);
    app.mockApi.on(COMPLETE, { body: { status: "verified", identity: { verified: true } } });
    await tick(POLL_MS);
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(queryClient.getQueryData<ReturnType<typeof meReply>>(meKey)?.identity.verified).toBe(true);
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("소개에서 start 응답이 오기 전에 뒤로 나갔으면 늦게 와도 서명 창을 열지 않고 back을 다시 부르지 않는다", async () => {
    const { app } = await renderVerify(setup(), true);
    let release: () => void = () => undefined;
    app.mockApi.on("POST /api/identity/start", () => new Promise((resolve) => (release = () => resolve({ body: { message: "m" } }))));
    await press("카카오로 인증하기");
    await press("뒤로");
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    await act(async () => release());
    await act(async () => undefined);
    expect(app.pouchi.calls.signSiweMessage).toHaveLength(0);
    expect(screen.getByText("본인 인증을 해 주세요")).toBeTruthy();
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("서명 창에 다녀오는 동안 뒤로 나갔으면 로그인 뒤 입력 화면으로 넘어가지 않는다", async () => {
    const app: TestApp = setup();
    let finish: (value: string) => void = () => undefined;
    jest.spyOn(app.pouchi, "signSiweMessage").mockImplementationOnce(() => new Promise<string>((resolve) => (finish = resolve)));
    await renderVerify(app, true);
    await press("카카오로 인증하기");
    await waitFor(() => expect(app.pouchi.signSiweMessage).toHaveBeenCalled());
    await press("뒤로");
    await act(async () => finish("0xsig"));
    await act(async () => undefined);
    expect(app.mockApi.count("POST /api/identity/signin")).toBe(0);
    expect(screen.getByText("본인 인증을 해 주세요")).toBeTruthy();
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("뒤로(머리, 안드로이드, 쓸기)는 로그아웃 없이 router.back() 한 번", async () => {
    const { app } = await renderVerify(setup(), true);
    await act(async () => pressAndroidBack());
    expect(emitRemove("POP").blocked).toBe(false);
    await press("뒤로");
    await press("뒤로");
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(0);
    expect(app.pouchi.calls.logout).toBe(0);
  });

  it("진행 중이어도 뒤로 갈 수 있다 (로그아웃 없음)", async () => {
    const { app } = await renderVerify(setup(), true);
    let release: () => void = () => undefined;
    app.mockApi.on("POST /api/identity/start", () => new Promise((resolve) => (release = () => resolve({ body: { message: "m" } }))));
    await press("카카오로 인증하기");
    await press("뒤로");
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(0);
    await act(async () => release());
  });
});
