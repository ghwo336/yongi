import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { mockRouter, resetRouter } from "../../../testing/router";
import { useOnlineStore } from "../../net/use-online";
import { ChatMenuContainer } from "./ChatMenuContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(() => {
  resetRouter();
  useOnlineStore.setState({ online: true });
});

async function renderMenu() {
  const app = createTestApp({ handlers: { "GET /api/perms": { status: 500, body: { error: { code: "INTERNAL", message: "x" } } } } });
  return renderWithApp(<ChatMenuContainer />, app, {});
}

describe("대화 메뉴 시트 (ChatMenu)", () => {
  it("줄 넷: 연결된 서비스, 내 권한, 모두 멈추기, 용이 소개 보기 (52초). 도움말 줄은 없다 (DR-113)", async () => {
    await renderMenu();
    await waitFor(() => expect(screen.getByText("용이 소개 보기")).toBeTruthy());
    const rows = screen.getAllByText(/^(연결된 서비스|내 권한|모두 멈추기|용이 소개 보기)$/).map((node) => node.props.children as string);
    expect(rows).toEqual(["연결된 서비스", "내 권한", "모두 멈추기", "용이 소개 보기"]);
    expect(screen.getByText("52초")).toBeTruthy();
    expect(screen.queryByText("도움말")).toBeNull();
  });

  it("용이 소개 보기: 시트를 닫고 재생 화면으로", async () => {
    await renderMenu();
    await waitFor(() => expect(screen.getByText("용이 소개 보기")).toBeTruthy());
    await fireEvent.press(screen.getByRole("button", { name: /용이 소개 보기/ }));
    expect(mockRouter.dismiss).toHaveBeenCalledTimes(1);
    expect(mockRouter.push).toHaveBeenCalledWith("/me/intro-video");
    expect(mockRouter.dismiss.mock.invocationCallOrder[0]).toBeLessThan(mockRouter.push.mock.invocationCallOrder[0] ?? 0);
  });
});
