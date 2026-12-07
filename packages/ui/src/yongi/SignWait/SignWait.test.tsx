import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { HIDDEN } from "../../testing";
import { SignWait } from "./SignWait";

describe("SignWait", () => {
  test("제목이 header, 설명을 그린다", async () => {
    await render(<SignWait species="flower" title="로그인해 주세요" desc="패스키로 돌아와요" />);
    expect(screen.getByRole("header")).toHaveTextContent("로그인해 주세요");
    expect(screen.getByText("패스키로 돌아와요")).toBeTruthy();
  });

  test("점 셋은 장식이고 맨 아래 (children 뒤)", async () => {
    await render(
      <SignWait species="flower" title="서명해 주세요">
        <Text>요약</Text>
      </SignWait>,
    );
    expect(screen.getAllByTestId("pulse-dot", HIDDEN)).toHaveLength(3);
    const order = screen.toJSON();
    const text = JSON.stringify(order);
    expect(text.indexOf("요약")).toBeLessThan(text.indexOf("pulse-dots"));
  });

  test("gap으로 세로 사이를 바꾼다 (기본 24, 서명 화면 22)", async () => {
    const { toJSON } = await render(<SignWait species="flower" title="제목" gap={22} />);
    expect(JSON.stringify(toJSON())).toContain('"gap":22');
  });

  test("기다림 점은 label로 읽히고 기본 글이 있다 (DR-35)", async () => {
    await render(<SignWait species="flower" title="제목" label="서명 기다리는 중" />);
    expect(screen.getByLabelText("서명 기다리는 중")).toBeTruthy();
    await render(<SignWait species="flower" title="제목" />);
    expect(screen.getByLabelText("기다리는 중")).toBeTruthy();
  });
});
