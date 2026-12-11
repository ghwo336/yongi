import { act, fireEvent, screen, waitFor } from "@testing-library/react-native";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { ME } from "../../../testing/chat";
import type { MockHandler } from "../../../testing/mock-api";
import { mockRouter, resetRouter } from "../../../testing/router";
import { ScrollView } from "react-native";
import { emitTabRepress } from "../../layout/tab-press";
import { useOnlineStore } from "../../net/use-online";
import { MeContainer } from "./MeContainer";
import { RenameYongiContainer } from "./RenameYongiContainer";
import { SpeciesContainer } from "./SpeciesContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
});

const address = "0x" + "9c".repeat(20);
const wallet = { balance: "0", balanceText: "54,000원", address, addressShort: "0x9c9c…9c9c", recent: [] };
const meBody = { ...ME, identity: { verified: true, methodLabel: "카카오로 됨" } };

async function renderMe(handlers: Record<string, MockHandler> = {}, me: unknown = meBody) {
  const app = createTestApp({ handlers: { "GET /api/me": { body: me }, "GET /api/errands/stats": { body: { doneCount: 23 } }, "GET /api/wallet": { body: wallet }, ...handlers } });
  const view = await renderWithApp(<MeContainer />, app, {});
  return { app, ...view };
}

describe("나 탭 (Me, MeNew)", () => {
  it("보드 글: 프로필 줄(이름님 N번), 지갑 잔액, 인증 방법, 설정 줄", async () => {
    await renderMe();
    await waitFor(() => expect(screen.getByText("호재님 심부름 23번 다녀왔어용")).toBeTruthy());
    for (const text of ["꽃용이", "지갑", "54,000원", "본인 인증", "카카오로 됨", "용이 바꾸기", "알림", "마루 체인 기록", "연결된 서비스", "로그아웃", "계정 지우기"]) expect(screen.getAllByText(text).length).toBeGreaterThan(0);
  });

  it("나 탭을 다시 누르면 맨 위로 스크롤한다", async () => {
    const spy = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => undefined);
    await renderMe();
    await waitFor(() => expect(screen.getByText("호재님 심부름 23번 다녀왔어용")).toBeTruthy());
    emitTabRepress("perms");
    expect(spy).not.toHaveBeenCalled();
    emitTabRepress("me");
    expect(spy).toHaveBeenCalledWith({ y: 0, animated: true });
    spy.mockRestore();
  });

  it("중고 거래 줄: 인증한 사람에게만, 값은 파는 중 N, 누르면 내 중고 거래", async () => {
    const lst = (id: string, status: string) => ({ id, errandId: "e" + id, title: "t", body: "b", photos: [], priceShown: "1원", area: "a", slots: [], status });
    await renderMe({ "GET /api/market/mine": { body: { listings: [lst("1", "listed"), lst("2", "matched"), lst("3", "withdrawn")], wants: [], deals: [] } } });
    await waitFor(() => expect(screen.getByText("파는 중 2")).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: /중고 거래/ }));
    expect(mockRouter.push).toHaveBeenCalledWith("/me/market");
  });

  it("인증 전이면 중고 거래 줄이 없다 (MeNew)", async () => {
    await renderMe({}, { ...ME, identity: { verified: false } });
    await waitFor(() => expect(screen.getByText("아직 안 했어요")).toBeTruthy());
    expect(screen.queryByText("중고 거래")).toBeNull();
  });

  it("본인 인증 줄: 안 됨이면 쌓이는 verify-identity로, 됨이면 아무 일 없음", async () => {
    await renderMe({}, { ...ME, identity: { verified: false } });
    await waitFor(() => expect(screen.getByText("아직 안 했어요")).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: /본인 인증/ }));
    expect(mockRouter.push).toHaveBeenCalledWith("/verify-identity");
  });

  it("본인 인증 줄: 됨이면 눌러도 아무 일 없다", async () => {
    await renderMe();
    await waitFor(() => expect(screen.getByText("카카오로 됨")).toBeTruthy());
    mockRouter.push.mockClear();
    // 됨이면 줄에 누르는 동작이 없다 (버튼이 아니라 글로만 있다)
    expect(screen.queryByRole("button", { name: /본인 인증/ })).toBeNull();
    expect(screen.getByText("본인 인증")).toBeTruthy();
    expect(mockRouter.push).not.toHaveBeenCalled();
  });

  it("처음(심부름 0, 인증 안 됨): 처음 글과 아직 안 했어요", async () => {
    await renderMe({ "GET /api/errands/stats": { body: { doneCount: 0 } } }, { ...ME, identity: { verified: false } });
    await waitFor(() => expect(screen.getByText("아직 함께 다녀온 심부름이 없어용")).toBeTruthy());
    expect(screen.getByText("아직 안 했어요")).toBeTruthy();
  });

  it("지갑, 용이 바꾸기, 연결된 서비스는 화면으로, 마루 체인 기록은 외부 브라우저로", async () => {
    const { app } = await renderMe();
    await waitFor(() => expect(screen.getByText("54,000원")).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: /지갑/ }));
    expect(mockRouter.push).toHaveBeenCalledWith("/me/wallet");
    await fireEvent.press(screen.getByRole("button", { name: /용이 바꾸기/ }));
    expect(mockRouter.push).toHaveBeenCalledWith("/me/species");
    await fireEvent.press(screen.getByRole("button", { name: /알림/ }));
    expect(mockRouter.push).toHaveBeenCalledWith("/me/alerts");
    await fireEvent.press(screen.getByRole("button", { name: /계정 지우기/ }));
    expect(mockRouter.push).toHaveBeenCalledWith("/me/delete");
    await fireEvent.press(screen.getByRole("button", { name: /연결된 서비스/ }));
    expect(mockRouter.push).toHaveBeenCalledWith("/me/services");
    await fireEvent.press(screen.getByRole("button", { name: /마루 체인 기록/ }));
    expect(app.links.openExternal).toHaveBeenCalledWith(expect.stringContaining("/address/" + address));
  });

  it("용이 소개 보기 줄 (DR-113): 알림 묶음과 연결된 서비스 묶음 사이 한 줄, 값은 영상 길이, 누르면 재생 화면", async () => {
    await renderMe();
    await waitFor(() => expect(screen.getByText("용이 소개 보기")).toBeTruthy());
    expect(screen.getByText("52초")).toBeTruthy();
    expect(screen.getByTestId("icon-play", { includeHiddenElements: true })).toBeTruthy();
    const texts = screen.getAllByText(/^(알림|마루 체인 기록|용이 소개 보기|연결된 서비스)$/).map((node) => node.props.children as string);
    expect(texts).toEqual(["알림", "마루 체인 기록", "용이 소개 보기", "연결된 서비스"]);
    await fireEvent.press(screen.getByRole("button", { name: /용이 소개 보기/ }));
    expect(mockRouter.push).toHaveBeenCalledWith("/me/intro-video");
  });

  it("로그아웃은 확인 창 없이 Start로", async () => {
    const { app } = await renderMe({ "POST /api/auth/logout": { status: 204 } });
    await waitFor(() => expect(screen.getByRole("button", { name: /로그아웃/ })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: /로그아웃/ }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/start"));
    expect(app.mockApi.count("POST /api/auth/logout")).toBe(1);
    expect(app.kyc.clear).toHaveBeenCalledTimes(1);
  });

  it("로그아웃: KYC 쿠키 정리가 실패해도 Start로 간다", async () => {
    const { app } = await renderMe({ "POST /api/auth/logout": { status: 204 } });
    app.kyc.clear.mockRejectedValueOnce(new Error("x"));
    await waitFor(() => expect(screen.getByRole("button", { name: /로그아웃/ })).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: /로그아웃/ }));
    await waitFor(() => expect(mockRouter.replace).toHaveBeenCalledWith("/start"));
  });

  it("읽기 실패는 불러오지 못했어요", async () => {
    await renderMe({ "GET /api/wallet": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } });
    await waitFor(() => expect(screen.getByText("불러오지 못했어요")).toBeTruthy());
  });
});

describe("용이 바꾸기 (Species)", () => {
  async function renderSpecies(handlers: Record<string, MockHandler> = {}) {
    const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, ...handlers } });
    const view = await renderWithApp(<SpeciesContainer />, app, { me: ME });
    return { app, ...view };
  }

  it("카드 넷, 지금 용이 표시, 안내 한 줄. 고른 것은 선택됨", async () => {
    await renderSpecies();
    await waitFor(() => expect(screen.getByText("숲용이")).toBeTruthy());
    expect(screen.getByText("지금 용이")).toBeTruthy();
    expect(screen.getAllByText("바꾸기")).toHaveLength(3);
    expect(screen.getByText("바꿔도 심부름 기록과 권한은 그대로예요. 앱 색만 바뀌어요.")).toBeTruthy();
    expect(screen.getByRole("radio", { name: /꽃용이/ })).toBeChecked();
  });

  it("다른 종을 누르면 PATCH { species }만 보내고 응답 뒤에 바뀐다 (이름은 보내지 않는다)", async () => {
    const { app } = await renderSpecies({ "PATCH /api/me": () => ({ body: { user: { ...ME.user, species: "water" } } }) });
    await waitFor(() => expect(screen.getByRole("radio", { name: /물용이/ })).toBeTruthy());
    await fireEvent.press(screen.getByRole("radio", { name: /물용이/ }));
    await waitFor(() => expect(app.mockApi.count("PATCH /api/me")).toBe(1));
    expect(app.mockApi.requests.find((r) => r.key === "PATCH /api/me")?.body).toEqual({ species: "water" });
    await waitFor(() => expect(screen.getByRole("radio", { name: /물용이/ })).toBeChecked());
  });

  it("고른 종을 누르거나 끊겨 있으면 서버를 부르지 않는다", async () => {
    const { app } = await renderSpecies();
    await waitFor(() => expect(screen.getByRole("radio", { name: /꽃용이/ })).toBeTruthy());
    await fireEvent.press(screen.getByRole("radio", { name: /꽃용이/ }));
    await act(async () => useOnlineStore.setState({ online: false }));
    await fireEvent.press(screen.getByRole("radio", { name: /별용이/ }));
    expect(app.mockApi.count("PATCH /api/me")).toBe(0);
  });

  it("PATCH 실패는 원래 종 그대로", async () => {
    const { app } = await renderSpecies({ "PATCH /api/me": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } });
    await waitFor(() => expect(screen.getByRole("radio", { name: /별용이/ })).toBeTruthy());
    await fireEvent.press(screen.getByRole("radio", { name: /별용이/ }));
    await waitFor(() => expect(app.mockApi.count("PATCH /api/me")).toBe(1));
    expect(screen.getByRole("radio", { name: /꽃용이/ })).toBeChecked();
  });

  it("뒤로", async () => {
    await renderSpecies();
    await fireEvent.press(screen.getByRole("button", { name: "뒤로" }));
    expect(mockRouter.back).toHaveBeenCalled();
  });
});

describe("용이 이름 바꾸기 (RenameYongi)", () => {
  async function renderRename(handlers: Record<string, MockHandler> = {}) {
    const app = createTestApp({ handlers: { "GET /api/me": { body: ME }, ...handlers } });
    const view = await renderWithApp(<RenameYongiContainer />, app, { me: ME });
    return { app, ...view };
  }

  it("용이 바꾸기 화면 맨 위 그룹의 이름 줄(edit 아이콘, 지금 이름, chevron)은 /me/rename으로 간다 (DR-74)", async () => {
    const app = createTestApp({ handlers: { "GET /api/me": { body: ME } } });
    await renderWithApp(<SpeciesContainer />, app, { me: ME });
    await waitFor(() => expect(screen.getByRole("button", { name: "이름, 꽃용이" })).toBeTruthy());
    expect(screen.getByTestId("icon-edit", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.getByTestId("icon-chevron", { includeHiddenElements: true })).toBeTruthy();
    expect(screen.queryByText("이름 바꾸기")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "이름, 꽃용이" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/me/rename");
  });

  it("보드 글: 제목, 현재 이름이 채워진 칸, 안내, 저장", async () => {
    await renderRename();
    await waitFor(() => expect(screen.getByDisplayValue("꽃용이")).toBeTruthy());
    expect(screen.getByText("용이 이름")).toBeTruthy();
    expect(screen.getByText("2~12자. 중고 거래에서 상대 용이에게도 이 이름이 보여요.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "저장" })).toBeTruthy();
  });

  it("1자나 13자면 저장이 꺼지고 서버를 부르지 않는다, 2자와 12자는 켜진다", async () => {
    const { app } = await renderRename();
    const input = await screen.findByDisplayValue("꽃용이");
    for (const bad of ["꽃", "   ", "가".repeat(13)]) {
      await fireEvent.changeText(input, bad);
      await fireEvent.press(screen.getByRole("button", { name: "저장" }));
      expect(screen.getByRole("button", { name: "저장" })).toBeDisabled();
    }
    expect(app.mockApi.count("PATCH /api/me")).toBe(0);
    for (const good of ["가나", "가".repeat(12)]) {
      await fireEvent.changeText(input, good);
      expect(screen.getByRole("button", { name: "저장" })).not.toBeDisabled();
    }
  });

  it("저장: PATCH { yongiName }(앞뒤 공백 없이), 응답 뒤에 뒤로 가고 me를 다시 읽는다", async () => {
    let name = "꽃용이";
    const { app } = await renderRename({
      "GET /api/me": () => ({ body: { ...ME, user: { ...ME.user, yongiName: name } } }),
      "PATCH /api/me": ({ body }) => {
        name = (body as { yongiName: string }).yongiName;
        return { body: { user: { ...ME.user, yongiName: name } } };
      },
    });
    const input = await screen.findByDisplayValue("꽃용이");
    await fireEvent.changeText(input, "  보리  ");
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(app.mockApi.requests.find((r) => r.key === "PATCH /api/me")?.body).toEqual({ yongiName: "보리" });
    expect(app.mockApi.count("GET /api/me")).toBeGreaterThanOrEqual(2);
  });

  it("바꾸지 않고 저장하면 서버 없이 뒤로, 끊겨 있으면 저장이 꺼진다", async () => {
    const { app } = await renderRename();
    await screen.findByDisplayValue("꽃용이");
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(mockRouter.back).toHaveBeenCalled());
    expect(app.mockApi.count("PATCH /api/me")).toBe(0);
    await act(async () => useOnlineStore.setState({ online: false }));
    expect(screen.getByRole("button", { name: "저장" })).toBeDisabled();
  });

  it("서버가 거절하면 칸 아래에 서버 글을 보이고 화면에 남는다", async () => {
    await renderRename({ "PATCH /api/me": { status: 400, body: { error: { code: "VALIDATION", message: "이름은 2~12자로 적어 주세요", field: "yongiName" } } } });
    const input = await screen.findByDisplayValue("꽃용이");
    await fireEvent.changeText(input, "새이름");
    await fireEvent.press(screen.getByRole("button", { name: "저장" }));
    await waitFor(() => expect(screen.getByText("이름은 2~12자로 적어 주세요")).toBeTruthy());
    expect(mockRouter.back).not.toHaveBeenCalled();
  });
});
