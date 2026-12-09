import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { meKey } from "../../me/hooks/use-me";
import { MarooKycError } from "../../../lib/maroo-kyc";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { meReply } from "../../../testing/mock-api";
import { emitRemove, pressAndroidBack, focus, mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { BACKOFF_POLL_MS, POLL_MS, VerifyContainer, WAIT_LIMIT_MS } from "./VerifyContainer";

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
const FILL = { name: "홍길동", phone: "010-1234-5678", birth: "19960321" };
// verify-allow: R10 시험용 가짜 주소 (체인 값 아님)
const WALLET = "0x00000000000000000000000000000000000000b2";
const UID = "0x" + "cd".repeat(32);
const TAKEN = "0x9F3c-fake-address-A17b";

function setup() {
  return createTestApp({
    handlers: {
      "GET /api/wallet": { body: { balance: "0", balanceText: "0원", address: WALLET, addressShort: "0x0000\u2026b2", recent: [] } },
      [COMPLETE]: { body: { identity: { verified: true, methodLabel: "카카오로 됨" } } },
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
const never = <T,>(): { promise: Promise<T>; resolve: (v: T) => void } => {
  let resolve: (v: T) => void = () => undefined;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};

describe("소개 (Verify)", () => {
  it("시안 글 (한마디, 제목, 설명, 목록 셋, 버튼 둘)", async () => {
    await renderVerify();
    expect(screen.getByText("한 번만 하면 돼용")).toBeTruthy();
    expect(screen.getByText("본인 인증을 해 주세요")).toBeTruthy();
    expect(screen.getByText("인증했다는 결과만 마루 체인에 남아요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "카카오로 인증하기" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "나중에" })).toBeTruthy();
  });

  it("끊김이면 인증하기와 나중에 비활성, 눌러도 아무것도 부르지 않는다", async () => {
    useOnlineStore.setState({ online: false });
    const { app } = await renderVerify();
    expect(screen.getByRole("button", { name: "카카오로 인증하기" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "나중에" })).toBeDisabled();
    await fireEvent.press(screen.getByRole("button", { name: "카카오로 인증하기" }));
    await act(async () => undefined);
    expect(app.kyc.login).not.toHaveBeenCalled();
  });

  it("카카오로 인증하기: 내 지갑 주소로 KYC 로그인(파우치 서명 한 번) 뒤 입력 화면 (우리 서버는 KYC를 지나지 않는다)", async () => {
    const { app } = await toForm();
    expect(app.kyc.login).toHaveBeenCalledWith(WALLET, expect.any(Function));
    expect(app.pouchi.calls.signSiweMessage).toEqual(["siwe-message"]);
    expect(app.mockApi.requests.map((r) => r.key)).not.toContain(expect.stringContaining("/api/identity"));
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("서명 창을 못 열면(UNSUPPORTED) VerifySignFail 화면, 다시 시도로 다시 서명한다 (DR-59)", async () => {
    const app = setup();
    jest.spyOn(app.pouchi, "signSiweMessage").mockRejectedValueOnce(Object.assign(new Error("x"), { name: "PouchiError", code: "UNSUPPORTED" }));
    await renderVerify(app);
    await press("카카오로 인증하기");
    await waitFor(() => expect(screen.getByText("인증을 시작할 수 없어요")).toBeTruthy());
    expect(screen.getByText(/파우치에서 서명을 받지 못했어요/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "나중에" })).toBeTruthy();
    expect(app.pouchi.signSiweMessage).toHaveBeenCalledTimes(1);
    await press("다시 시도");
    await waitFor(() => expect(screen.getByText("인증 정보를 입력해 주세요")).toBeTruthy());
    expect(app.pouchi.signSiweMessage).toHaveBeenCalledTimes(2);
  });

  it("VerifySignFail: 뒤로는 소개로, 쌓이는 화면에는 나중에가 없다", async () => {
    const app = setup();
    jest.spyOn(app.pouchi, "signSiweMessage").mockRejectedValueOnce(new Error("x"));
    await renderVerify(app, true);
    await press("카카오로 인증하기");
    await waitFor(() => expect(screen.getByText("인증을 시작할 수 없어요")).toBeTruthy());
    expect(screen.queryByRole("button", { name: "나중에" })).toBeNull();
    await press("뒤로");
    expect(screen.getByText("본인 인증을 해 주세요")).toBeTruthy();
  });

  it("KYC 서버에 닿지 않으면(소개) VerifyServerError, 다시 시도로 같은 동작을 사람이 다시 한다 (자동 재시도 없음)", async () => {
    const app = setup();
    app.kyc.login.mockRejectedValueOnce(new MarooKycError("unavailable", "x"));
    await renderVerify(app);
    await press("카카오로 인증하기");
    await waitFor(() => expect(screen.getByText("인증 서버에 연결하지 못했어요")).toBeTruthy());
    expect(app.kyc.login).toHaveBeenCalledTimes(1);
    await tick(POLL_MS * 5);
    expect(app.kyc.login).toHaveBeenCalledTimes(1);
    await press("다시 시도");
    await waitFor(() => expect(screen.getByText("인증 정보를 입력해 주세요")).toBeTruthy());
    expect(app.kyc.login).toHaveBeenCalledTimes(2);
  });

  it("KYC 서버에 닿지 않으면(요청 보내기) VerifyServerError, 입력값은 그대로 두고 다시 시도하면 같은 요청을 다시 보낸다", async () => {
    const app = setup();
    await toForm(app);
    await fillForm();
    app.kyc.request.mockRejectedValueOnce(new MarooKycError("unavailable", "x"));
    await press("인증 요청 보내기");
    await waitFor(() => expect(screen.getByText("인증 서버에 연결하지 못했어요")).toBeTruthy());
    await press("다시 시도");
    await waitFor(() => expect(screen.getByText("휴대폰에서 승인해 주세요")).toBeTruthy());
    expect(app.kyc.request).toHaveBeenCalledTimes(2);
  });

  it("KYC 주소가 없으면(닫힌 쪽) 소개 화면 그대로", async () => {
    const app = setup();
    app.kyc.login.mockRejectedValueOnce(new MarooKycError("unconfigured", "x"));
    await renderVerify(app);
    await press("카카오로 인증하기");
    await waitFor(() => expect(app.kyc.login).toHaveBeenCalled());
    await act(async () => undefined);
    expect(screen.getByText("본인 인증을 해 주세요")).toBeTruthy();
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
    const hold = never<void>();
    app.kyc.login.mockImplementationOnce(() => hold.promise);
    await press("카카오로 인증하기");
    await press("나중에");
    await press("뒤로");
    expect(app.mockApi.count("PATCH /api/me")).toBe(0);
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(0);
    await act(async () => hold.resolve());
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

  it("틀린 칸마다 1.5px danger 테두리와 danger 안내 글 (VerifyFormError 패턴). 눌러도 KYC로 안 간다. 고치면 그 칸만 사라진다", async () => {
    const { app } = await toForm();
    await press("인증 요청 보내기");
    expect(screen.getByText("이름을 다시 확인해 주세요")).toBeTruthy();
    expect(screen.getByText("전화번호 형식이 올바르지 않아요")).toBeTruthy();
    expect(screen.getByText("생년월일 8자리로 입력해 주세요 (예: 19900101)")).toBeTruthy();
    for (const label of ["이름", "전화번호", "생년월일"]) expect(screen.getByLabelText(label)).toHaveStyle({ borderWidth: 1.5 });
    expect(screen.queryByText("실명으로 입력해 주세요")).toBeNull();
    expect(app.kyc.request).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByLabelText("전화번호"), "01012345678");
    expect(screen.queryByText("전화번호 형식이 올바르지 않아요")).toBeNull();
    expect(screen.getByLabelText("전화번호")).not.toHaveStyle({ borderWidth: 1.5 });
    expect(screen.getByText("이름을 다시 확인해 주세요")).toBeTruthy();
  });

  it("전화번호만 틀리면 그 칸만 표시한다 (보드 VerifyFormError)", async () => {
    const { app } = await toForm();
    await fillForm({ ...FILL, phone: "01012345" });
    await press("인증 요청 보내기");
    expect(screen.getByText("전화번호 형식이 올바르지 않아요")).toBeTruthy();
    expect(screen.queryByText("이름을 다시 확인해 주세요")).toBeNull();
    expect(screen.queryByText("생년월일 8자리로 입력해 주세요 (예: 19900101)")).toBeNull();
    expect(screen.getByText("실명으로 입력해 주세요")).toBeTruthy();
    expect(screen.getByLabelText("이름")).not.toHaveStyle({ borderWidth: 1.5 });
    expect(app.kyc.request).not.toHaveBeenCalled();
  });

  it("없는 날짜, 미래 날짜(KST 기준)도 틀린 것", async () => {
    jest.useFakeTimers({ now: Date.UTC(2026, 11, 4, 15, 30) }); // UTC 12/4 15:30 = KST 12/5 00:30
    const { app } = await toForm();
    await fillForm({ ...FILL, birth: "20261206" });
    await press("인증 요청 보내기");
    expect(screen.getByLabelText("생년월일")).toHaveStyle({ borderWidth: 1.5 });
    await fillForm({ ...FILL, birth: "19960231" });
    await press("인증 요청 보내기");
    expect(screen.getByLabelText("생년월일")).toHaveStyle({ borderWidth: 1.5 });
    expect(app.kyc.request).not.toHaveBeenCalled();
    await fillForm({ ...FILL, birth: "20261205" }); // KST 오늘은 괜찮다
    await press("인증 요청 보내기");
    await waitFor(() => expect(app.kyc.request).toHaveBeenCalled());
  });

  it("끊김이면 보내기 비활성", async () => {
    await toForm();
    await act(async () => useOnlineStore.setState({ online: false }));
    expect(screen.getByRole("button", { name: "인증 요청 보내기" })).toBeDisabled();
  });

  it("뒤로는 소개로 (로그아웃 아님)", async () => {
    const { app } = await toForm();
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

  it("KYC 로그인을 잃었다고 하면 서명부터 한 번 다시 하고 한 번만 다시 보낸다 (입력값은 KYC로만)", async () => {
    const app = setup();
    app.kyc.request.mockRejectedValueOnce(new MarooKycError("unauthorized", "x"));
    await toForm(app);
    await fillForm();
    await press("인증 요청 보내기");
    await waitFor(() => expect(screen.getByText("휴대폰에서 승인해 주세요")).toBeTruthy());
    expect(app.kyc.login).toHaveBeenCalledTimes(2);
    expect(app.kyc.request).toHaveBeenCalledTimes(2);
    expect(app.kyc.request).toHaveBeenLastCalledWith({ name: "홍길동", phone: "010-1234-5678", birthdate: "1996.03.21" });
    expect(JSON.stringify(app.mockApi.requests)).not.toContain("홍길동");
  });

  it("두 번째도 로그인을 잃었다고 하면 입력 화면 그대로, 더 반복하지 않는다", async () => {
    const app = setup();
    app.kyc.request.mockRejectedValue(new MarooKycError("unauthorized", "x"));
    await toForm(app);
    await fillForm();
    await press("인증 요청 보내기");
    await waitFor(() => expect(app.kyc.request).toHaveBeenCalledTimes(2));
    await act(async () => undefined);
    expect(app.kyc.login).toHaveBeenCalledTimes(2);
    expect(screen.getByText("인증 정보를 입력해 주세요")).toBeTruthy();
    expect(screen.getByRole("button", { name: "인증 요청 보내기" })).toBeEnabled();
  });

  it("요청이 이미 인증이면 바로 taken 화면, 그 지갑으로 로그인은 로그아웃 뒤 Start", async () => {
    const app = setup();
    app.kyc.request.mockResolvedValueOnce({ kind: "taken", address: TAKEN });
    await toForm(app);
    await fillForm();
    await press("인증 요청 보내기");
    await waitFor(() => expect(screen.getByText("이미 인증한 사람이에요")).toBeTruthy());
    expect(screen.getByText("0x9F3c\u2026A17b")).toBeTruthy();
    await press("그 지갑으로 로그인");
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/start"));
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(1);
  });
});

describe("대기 (VerifyWait)", () => {
  beforeEach(() => jest.useFakeTimers());

  it("KYC에 보낸 값과 시안 글, KYC가 준 대기 시간", async () => {
    const app = setup();
    app.kyc.request.mockResolvedValueOnce({ kind: "sent", resendCooldownSec: 27 });
    await toWait(app);
    expect(app.kyc.request).toHaveBeenCalledWith({ name: "홍길동", phone: "010-1234-5678", birthdate: "1996.03.21" });
    expect(screen.getByText("카카오 인증 알림을 보냈어요.\n휴대폰에서 확인하면 자동으로 넘어가요.")).toBeTruthy();
    expect(screen.getByLabelText("기다리는 중")).toBeTruthy();
    expect(screen.getByText("27초 후 다시 보낼 수 있어요")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "다시 보내기" })).toBeNull();
  });

  it("다시 보내기: 대기 시간(기본 30초)이 지나야 눌리고, 누르면 다시 요청하고 처음부터", async () => {
    const { app } = await toWait();
    expect(screen.getByText("30초 후 다시 보낼 수 있어요")).toBeTruthy();
    for (let i = 0; i < 30; i += 1) await tick(1000);
    expect(screen.queryByText(/초 후 다시 보낼 수 있어요/)).toBeNull();
    await press("다시 보내기");
    await waitFor(() => expect(app.kyc.request).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByText("30초 후 다시 보낼 수 있어요")).toBeTruthy());
  });

  it("다시 보내기 응답을 기다리는 사이 뒤로 나갔으면 늦은 응답이 화면을 바꾸지 않는다", async () => {
    const { app } = await toWait();
    for (let i = 0; i < 30; i += 1) await tick(1000);
    const hold = never<{ kind: "sent" }>();
    app.kyc.request.mockImplementationOnce(() => hold.promise);
    await press("다시 보내기");
    await press("뒤로");
    await act(async () => hold.resolve({ kind: "sent" }));
    expect(screen.getByText("인증 정보를 입력해 주세요")).toBeTruthy();
  });

  it("3초마다 KYC에 확인하고, 아직이면 계속 기다린다 (수동 확인 버튼 없음, 서버는 부르지 않는다)", async () => {
    const { app } = await toWait();
    expect(app.kyc.verify).not.toHaveBeenCalled();
    await tick(POLL_MS);
    expect(app.kyc.verify).toHaveBeenCalledTimes(1);
    await tick(POLL_MS);
    expect(app.kyc.verify).toHaveBeenCalledTimes(2);
    expect(app.mockApi.count(COMPLETE)).toBe(0);
    expect(screen.getByText("휴대폰에서 승인해 주세요")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "확인" })).toBeNull();
  });

  it("KYC에 닿지 않아도 계속 확인한다", async () => {
    const { app } = await toWait();
    app.kyc.verify.mockRejectedValueOnce(new MarooKycError("unavailable", "x"));
    await tick(POLL_MS);
    await tick(POLL_MS);
    expect(app.kyc.verify).toHaveBeenCalledTimes(2);
    expect(screen.getByText("휴대폰에서 승인해 주세요")).toBeTruthy();
  });

  it("KYC 완료 응답에서 attestation id를 꺼냈을 때만 서버에 넘기고, 서버가 인증됨이면 다음 단계로 (확인은 멈춘다)", async () => {
    const app = setup();
    const { queryClient } = await toWait(app);
    app.kyc.verify.mockResolvedValue({ kind: "verified", attestationUid: UID });
    await tick(POLL_MS);
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/pick"));
    expect(app.mockApi.requests.find((r) => r.key === COMPLETE)?.body).toEqual({ result: { attestationUid: UID } });
    expect(queryClient.getQueryData<ReturnType<typeof meReply>>(meKey)?.identity.verified).toBe(true);
    await tick(POLL_MS * 3);
    expect(app.kyc.verify).toHaveBeenCalledTimes(1);
    expect(app.mockApi.count(COMPLETE)).toBe(1);
  });

  it("서버가 체인에서 인증됨이 아니라고(verified:false) 하면 확인을 멈추고 VerifyChainUnconfirmed (KYC도 서버도 더 부르지 않는다)", async () => {
    const app = setup();
    await toWait(app);
    app.mockApi.on(COMPLETE, { body: { identity: { verified: false } } });
    app.kyc.verify.mockResolvedValue({ kind: "verified", attestationUid: UID });
    await tick(POLL_MS);
    expect(screen.getByText("인증을 아직 확인하지 못했어요")).toBeTruthy();
    expect(screen.getByText("아직 확인되지 않았어요. 잠시 뒤 다시 확인을 눌러 주세요.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "다시 확인" })).toBeTruthy();
    await tick(POLL_MS * 5);
    expect(app.kyc.verify).toHaveBeenCalledTimes(1);
    expect(app.mockApi.count(COMPLETE)).toBe(1);
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("VerifyChainUnconfirmed: 다시 확인은 받아 둔 id로 대기에 돌아가 체인 확인을 다시 한다 (새 요청 없음). 되면 넘어간다", async () => {
    const app = setup();
    await toWait(app);
    app.mockApi.on(COMPLETE, { body: { identity: { verified: false } } });
    app.kyc.verify.mockResolvedValue({ kind: "verified", attestationUid: UID });
    await tick(POLL_MS);
    expect(screen.getByRole("button", { name: "나중에" })).toBeTruthy();
    app.mockApi.on(COMPLETE, { body: { identity: { verified: true } } });
    const requests = app.kyc.request.mock.calls.length;
    await press("다시 확인");
    expect(screen.getByText("휴대폰에서 승인해 주세요")).toBeTruthy();
    await tick(POLL_MS);
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/pick"));
    expect(app.kyc.request).toHaveBeenCalledTimes(requests);
    expect(app.kyc.verify).toHaveBeenCalledTimes(1);
    expect(app.mockApi.count(COMPLETE)).toBe(2);
  });

  it("VerifyChainUnconfirmed: 쌓이는 화면에는 나중에가 없다", async () => {
    const app = setup();
    await toWait(app, true);
    app.mockApi.on(COMPLETE, { body: { identity: { verified: false } } });
    app.kyc.verify.mockResolvedValue({ kind: "verified", attestationUid: UID });
    await tick(POLL_MS);
    expect(screen.getByText("인증을 아직 확인하지 못했어요")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "나중에" })).toBeNull();
  });

  it("서버가 SERVICE_UNAVAILABLE이면 같은 id로 계속 부르지 않고 간격을 늘린다 (3초 에서 15초), 되살아나면 넘어간다", async () => {
    const app = setup();
    await toWait(app);
    app.mockApi.on(COMPLETE, { status: 503, body: { error: { code: "SERVICE_UNAVAILABLE", message: "x" } } });
    app.kyc.verify.mockResolvedValue({ kind: "verified", attestationUid: UID });
    await tick(POLL_MS);
    expect(app.mockApi.count(COMPLETE)).toBe(1);
    await tick(POLL_MS * 4);
    expect(app.mockApi.count(COMPLETE)).toBe(1);
    expect(screen.getByText("휴대폰에서 승인해 주세요")).toBeTruthy();
    app.mockApi.on(COMPLETE, { body: { identity: { verified: true } } });
    await tick(BACKOFF_POLL_MS);
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/pick"));
    expect(app.kyc.verify).toHaveBeenCalledTimes(1);
  });

  it("끝내 인증됨이 안 되면 5분 뒤 체인 확인 안 됨 화면 (승인 id는 받았는데 서버가 계속 못 답해도)", async () => {
    const app = setup();
    await toWait(app);
    app.mockApi.on(COMPLETE, { status: 503, body: { error: { code: "SERVICE_UNAVAILABLE", message: "x" } } });
    app.kyc.verify.mockResolvedValue({ kind: "verified", attestationUid: UID });
    await tick(WAIT_LIMIT_MS + BACKOFF_POLL_MS);
    expect(screen.getByText("인증을 아직 확인하지 못했어요")).toBeTruthy();
    const count = app.mockApi.count(COMPLETE);
    await tick(BACKOFF_POLL_MS * 3);
    expect(app.mockApi.count(COMPLETE)).toBe(count);
  });

  it("인증됨이 되면 KYC 쿠키를 정리한다 (실패해도 넘어간다)", async () => {
    const app = setup();
    await toWait(app);
    app.kyc.clear.mockRejectedValueOnce(new Error("x"));
    app.kyc.verify.mockResolvedValue({ kind: "verified", attestationUid: UID });
    await tick(POLL_MS);
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/pick"));
    expect(app.kyc.clear).toHaveBeenCalledTimes(1);
  });

  it("요청 응답이 내 지갑으로 이미 인증이면 taken이 아니라 대기로 가서 확인에서 id를 기다린다", async () => {
    const app = setup();
    app.kyc.request.mockResolvedValueOnce({ kind: "taken", address: WALLET.toUpperCase().replace("0X", "0x") });
    await toWait(app);
    expect(screen.queryByText("이미 인증한 사람이에요")).toBeNull();
    app.kyc.verify.mockResolvedValue({ kind: "verified", attestationUid: UID });
    await tick(POLL_MS);
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/pick"));
    expect(app.mockApi.requests.find((r) => r.key === COMPLETE)?.body).toEqual({ result: { attestationUid: UID } });
  });

  it("5분 동안 KYC가 계속 pending이면 만료 화면, 확인은 멈춘다", async () => {
    const { app } = await toWait();
    await tick(WAIT_LIMIT_MS + POLL_MS);
    expect(screen.getByText("인증 요청이 만료됐어요")).toBeTruthy();
    const count = app.kyc.verify.mock.calls.length;
    await tick(POLL_MS * 5);
    expect(app.kyc.verify).toHaveBeenCalledTimes(count);
  });

  it("KYC가 요청 없음(expired)이라고 하면 바로 만료 화면, KYC 로그인을 잃어도", async () => {
    const { app } = await toWait();
    app.kyc.verify.mockResolvedValueOnce({ kind: "expired" });
    await tick(POLL_MS);
    expect(screen.getByText("인증 요청이 만료됐어요")).toBeTruthy();
    expect(screen.getByText("시간이 지났거나 요청을 찾지 못했어요.\n다시 요청해 주세요.")).toBeTruthy();
    await press("다시 요청하기");
    expect(screen.getByText("인증 정보를 입력해 주세요")).toBeTruthy();
    expect(screen.getByLabelText("이름")).toHaveDisplayValue("홍길동");
    app.kyc.verify.mockRejectedValueOnce(new MarooKycError("unauthorized", "x"));
    await press("인증 요청 보내기");
    await waitFor(() => expect(screen.getByText("휴대폰에서 승인해 주세요")).toBeTruthy());
    await tick(POLL_MS);
    expect(screen.getByText("인증 요청이 만료됐어요")).toBeTruthy();
  });

  it("KYC가 다른 지갑 주소로 이미 인증했다고 하면 줄여서 보여 준다. 내 지갑이면 taken이 아니다", async () => {
    const app = setup();
    await toWait(app);
    app.kyc.verify.mockResolvedValueOnce({ kind: "taken", address: WALLET.toUpperCase().replace("0X", "0x") });
    await tick(POLL_MS);
    expect(screen.getByText("휴대폰에서 승인해 주세요")).toBeTruthy();
    app.kyc.verify.mockResolvedValueOnce({ kind: "taken", address: TAKEN });
    await tick(POLL_MS);
    expect(screen.getByText("이미 인증한 사람이에요")).toBeTruthy();
    expect(screen.getByText("0x9F3c\u2026A17b")).toBeTruthy();
    expect(screen.getByText("이미 인증한 지갑")).toBeTruthy();
  });

  it("Taken의 뒤로(두 곳)는 입력으로", async () => {
    const app = setup();
    app.kyc.request.mockResolvedValueOnce({ kind: "taken", address: TAKEN });
    await toForm(app);
    await fillForm();
    await press("인증 요청 보내기");
    await waitFor(() => expect(screen.getByText("이미 인증한 사람이에요")).toBeTruthy());
    await fireEvent.press(screen.getAllByRole("button", { name: "뒤로" })[1]!);
    expect(screen.getByText("인증 정보를 입력해 주세요")).toBeTruthy();
  });

  it("뒤로 나가면(입력으로) 확인을 멈춘다", async () => {
    const { app } = await toWait();
    await press("뒤로");
    expect(screen.getByText("인증 정보를 입력해 주세요")).toBeTruthy();
    await tick(POLL_MS * 3);
    expect(app.kyc.verify).not.toHaveBeenCalled();
  });

  it("화면을 닫으면 확인을 멈춘다", async () => {
    const { app, unmount } = await toWait();
    await unmount();
    await tick(POLL_MS * 3);
    expect(app.kyc.verify).not.toHaveBeenCalled();
  });

  it("확인 응답이 오기 전에 뒤로 나갔으면 늦게 와도 넘어가지 않는다", async () => {
    const { app } = await toWait();
    const hold = never<{ kind: "verified"; attestationUid: string }>();
    app.kyc.verify.mockImplementationOnce(() => hold.promise);
    await tick(POLL_MS);
    await press("뒤로");
    await act(async () => hold.resolve({ kind: "verified", attestationUid: UID }));
    await tick(1);
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(app.mockApi.count(COMPLETE)).toBe(0);
    expect(screen.getByText("인증 정보를 입력해 주세요")).toBeTruthy();
  });

  it("다음 단계로 가는 데 실패하면 확인을 다시 시작해 다시 시도한다 (처리 안 된 거절 없음)", async () => {
    const app = setup();
    await toWait(app);
    app.push.hasAsked.mockResolvedValue(false);
    // me 캐시를 비워 goNext가 서버에서 읽게 하고, 처음에는 실패하게 한다
    let fail = true;
    app.mockApi.on("GET /api/me", () => (fail ? { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } : { body: meReply({ verified: true }) }));
    app.kyc.verify.mockResolvedValue({ kind: "verified", attestationUid: UID });
    clients.forEach((c) => (c as unknown as { removeQueries(): void }).removeQueries());
    await tick(POLL_MS);
    await waitFor(() => expect(app.mockApi.count("GET /api/me")).toBe(1));
    expect(mockRouter.push).not.toHaveBeenCalled();
    fail = false;
    await tick(POLL_MS);
    await waitFor(() => expect(mockRouter.push).toHaveBeenCalledWith("/pick"));
    expect(screen.queryByText("인증 요청이 만료됐어요")).toBeNull();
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
    app.kyc.verify.mockResolvedValue({ kind: "verified", attestationUid: UID });
    await tick(POLL_MS);
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalledTimes(1));
    expect(queryClient.getQueryData<ReturnType<typeof meReply>>(meKey)?.identity.verified).toBe(true);
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  it("지갑 주소 응답이 오기 전에 뒤로 나갔으면 늦게 와도 KYC 로그인을 하지 않고 back을 다시 부르지 않는다", async () => {
    const { app } = await renderVerify(setup(), true);
    const hold = never<{ body: unknown }>();
    app.mockApi.on("GET /api/wallet", () => hold.promise);
    await press("카카오로 인증하기");
    await press("뒤로");
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    await act(async () => hold.resolve({ body: { balance: "0", balanceText: "0원", address: WALLET, addressShort: "x", recent: [] } }));
    await act(async () => undefined);
    expect(app.kyc.login).not.toHaveBeenCalled();
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("서명 창에 다녀오는 동안 뒤로 나갔으면 입력 화면으로 넘어가지 않는다", async () => {
    const app = setup();
    const hold = never<string>();
    jest.spyOn(app.pouchi, "signSiweMessage").mockImplementationOnce(() => hold.promise);
    await renderVerify(app, true);
    await press("카카오로 인증하기");
    await waitFor(() => expect(app.pouchi.signSiweMessage).toHaveBeenCalled());
    await press("뒤로");
    await act(async () => hold.resolve("0xsig"));
    await act(async () => undefined);
    expect(screen.getByText("본인 인증을 해 주세요")).toBeTruthy();
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it("OS 뒤로나 쓸기로 화면이 닫힌 뒤(언마운트) 늦게 온 응답은 서명 창을 열지 않는다", async () => {
    const app = setup();
    const { unmount } = await renderVerify(app, true);
    const hold = never<{ body: unknown }>();
    app.mockApi.on("GET /api/wallet", () => hold.promise);
    await press("카카오로 인증하기");
    await unmount();
    await act(async () => hold.resolve({ body: { balance: "0", balanceText: "0원", address: WALLET, addressShort: "x", recent: [] } }));
    await act(async () => undefined);
    expect(app.kyc.login).not.toHaveBeenCalled();
    expect(app.pouchi.calls.signSiweMessage).toHaveLength(0);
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
    const hold = never<{ body: unknown }>();
    app.mockApi.on("GET /api/wallet", () => hold.promise);
    await press("카카오로 인증하기");
    await press("뒤로");
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(0);
    await act(async () => hold.resolve({ body: { balance: "0", balanceText: "0원", address: WALLET, addressShort: "x", recent: [] } }));
  });
});
