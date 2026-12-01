import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color, radius } from "../../tokens";
import { CheckRow } from "./CheckRow";

describe("CheckRow", () => {
  test("통과: 회색 상자와 체크 원, 읽을 때 접두가 붙는다", async () => {
    await render(<CheckRow state="pass" text="가게가 받음" a11yPrefix="확인됨" />);
    expect(screen.getByTestId("check-row")).toHaveStyle({ backgroundColor: color.surface, borderRadius: radius.checkRow });
    expect(screen.getByTestId("check-row-pass", HIDDEN)).toBeTruthy();
    expect(screen.getByLabelText("확인됨, 가게가 받음")).toBeTruthy();
  });

  test("기다림: 점선 테두리와 점 셋", async () => {
    await render(<CheckRow state="wait" text="만드는 중" a11yPrefix="기다리는 중" />);
    expect(screen.getByTestId("check-row")).toHaveStyle({ borderStyle: "dashed", borderColor: color.dashed });
    expect(screen.getAllByTestId("pulse-dot", HIDDEN)).toHaveLength(3);
    expect(screen.getByLabelText("기다리는 중, 만드는 중")).toBeTruthy();
  });

  test("아직: 상자 없이 빈 원과 회색 글", async () => {
    await render(<CheckRow state="todo" text="배달 출발" a11yPrefix="아직" />);
    expect(screen.getByTestId("check-row")).not.toHaveStyle({ backgroundColor: color.surface });
    expect(screen.getByTestId("check-row-todo", HIDDEN)).toHaveStyle({ borderColor: color.chevron });
    expect(screen.getByText("배달 출발")).toHaveStyle({ color: color.muted });
  });
});
