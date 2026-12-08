import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color, radius } from "../../tokens";
import { fontFamilyFor } from "../../Text";
import { ServiceHeader } from "./ServiceHeader";

const props = { icon: "calendar" as const, name: "구글 캘린더", account: "hojae@gmail.com", state: "on" as const, statusLabel: "연결됨" };

describe("ServiceHeader", () => {
  test("아이콘 상자 48, 모서리 14, 회색 바탕, 아이콘 24", async () => {
    await render(<ServiceHeader {...props} />);
    expect(screen.getByTestId("service-header-box")).toHaveStyle({ width: 48, height: 48, borderRadius: radius.iconBoxLg, backgroundColor: color.surface });
    expect(screen.getByTestId("icon-calendar", HIDDEN).props.width).toBe(24);
  });

  test("이름은 20/700 header", async () => {
    await render(<ServiceHeader {...props} />);
    expect(screen.getByRole("header", { name: "구글 캘린더" })).toHaveStyle({ fontSize: 20, fontFamily: fontFamilyFor("700") });
  });

  test("연결됨: 계정 13 회색, 초록 체크와 600 글", async () => {
    await render(<ServiceHeader {...props} />);
    expect(screen.getByText("hojae@gmail.com ·")).toHaveStyle({ fontSize: 13, color: color.muted });
    expect(screen.getByText("연결됨")).toHaveStyle({ color: color.good, fontFamily: fontFamilyFor("600") });
    expect(screen.getByTestId("icon-check", HIDDEN)).toBeTruthy();
    expect(screen.getByLabelText("hojae@gmail.com, 연결됨")).toBeTruthy();
  });

  test("만료: 체크 자리에 빨강 알림 아이콘 13과 600 글, 체크 없음", async () => {
    await render(<ServiceHeader {...props} state="expired" statusLabel="만료" />);
    expect(screen.getByText("만료")).toHaveStyle({ color: color.danger });
    expect(screen.queryByTestId("icon-check", HIDDEN)).toBeNull();
    expect(screen.getByTestId("icon-alert", HIDDEN)).toHaveProp("width", 13);
    expect(screen.getByText("만료")).toHaveStyle({ fontFamily: fontFamilyFor("600") });
  });

  test("계정 없음: 상태만", async () => {
    await render(<ServiceHeader {...props} account={undefined} />);
    expect(screen.queryByText(/·/)).toBeNull();
    expect(screen.getByLabelText("연결됨")).toBeTruthy();
  });
});
