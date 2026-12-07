import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { fontFamilyFor } from "../../Text";
import { ServiceLine } from "./ServiceLine";

const props = { icon: "mail" as const, name: "Gmail", line: "읽기만: 메일 제목, 보낸 사람, 확인 메일 본문" };

describe("ServiceLine", () => {
  test("아이콘 상자 36, 모서리 10, 회색 바탕, 아이콘 18", async () => {
    await render(<ServiceLine {...props} />);
    expect(screen.getByTestId("service-line-box")).toHaveStyle({ width: 36, height: 36, borderRadius: 10, backgroundColor: color.surface });
    expect(screen.getByTestId("icon-mail", HIDDEN).props.width).toBe(18);
  });

  test("이름 15/600, 줄 12/17 회색", async () => {
    await render(<ServiceLine {...props} />);
    expect(screen.getByText("Gmail")).toHaveStyle({ fontSize: 15, fontFamily: fontFamilyFor("600"), color: color.ink });
    expect(screen.getByText(props.line)).toHaveStyle({ fontSize: 12, lineHeight: 17, color: color.muted });
    expect(screen.getByText(props.line).props.numberOfLines).toBe(2);
  });

  test("이름과 줄을 한 번에 읽는다", async () => {
    await render(<ServiceLine {...props} />);
    expect(screen.getByLabelText(`Gmail, ${props.line}`)).toBeTruthy();
  });
});
