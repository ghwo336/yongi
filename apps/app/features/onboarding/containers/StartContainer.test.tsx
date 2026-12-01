import { fireEvent, screen } from "@testing-library/react-native";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { mockRouter, resetRouter } from "../../../testing/router";
import { StartContainer } from "./StartContainer";

jest.mock("expo-router", () => jest.requireActual("../../../testing/router").routerMock);

beforeEach(resetRouter);

describe("StartContainer", () => {
  it("시안 글이 그대로 보이고, 파우치로 시작하기는 Login으로 간다", async () => {
    const app = createTestApp();
    await renderWithApp(<StartContainer />, app);
    expect(screen.getByText(/말로 시키면/)).toBeTruthy();
    expect(screen.getByText(/마루 체인이 그 약속을 지켜요/)).toBeTruthy();
    expect(screen.getByText("처음이면 파우치 지갑이 같이 만들어져요")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "파우치로 시작하기" }));
    expect(mockRouter.push).toHaveBeenCalledWith("/login");
    expect(app.mockApi.requests).toHaveLength(0);
  });
});
