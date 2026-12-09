import { render, screen, userEvent } from "@testing-library/react-native";
import { color } from "../../tokens";
import { PeerTalkBar } from "./PeerTalkBar";

const needs = { title: "가격이 맞았어요.", body: "대화에서 확인하면 거래가 시작돼요.", action: "확인하러 가기" };

describe("PeerTalkBar", () => {
  test("말하기 알약은 버튼이고 누르면 부른다", async () => {
    const onTalk = jest.fn();
    await render(<PeerTalkBar label="꽃용이에게 말하기" onTalk={onTalk} />);
    await userEvent.press(screen.getByRole("button", { name: "꽃용이에게 말하기" }));
    expect(onTalk).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("peer-talk-pill")).toHaveStyle({ height: 48, borderRadius: 24, borderWidth: 1, borderColor: color.line });
  });

  test("기본에는 알림 판이 없다", async () => {
    await render(<PeerTalkBar label="꽃용이에게 말하기" onTalk={() => undefined} />);
    expect(screen.queryByTestId("peer-talk-needs")).toBeNull();
  });

  test("내 확인 필요: 제목과 글을 한 번 읽고 확인하러 가기는 버튼", async () => {
    const onPress = jest.fn();
    await render(<PeerTalkBar label="꽃용이에게 말하기" onTalk={() => undefined} needs={{ ...needs, onPress }} />);
    expect(screen.getByLabelText("가격이 맞았어요. 대화에서 확인하면 거래가 시작돼요.")).toBeTruthy();
    await userEvent.press(screen.getByRole("button", { name: "확인하러 가기" }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("peer-talk-needs")).toHaveStyle({ backgroundColor: "#FBE6EE", borderRadius: 16 });
  });

  test("돈 버튼이 없다: 버튼은 말하기와 확인하러 가기뿐", async () => {
    await render(<PeerTalkBar label="꽃용이에게 말하기" onTalk={() => undefined} needs={{ ...needs, onPress: () => undefined }} />);
    expect(screen.getAllByRole("button").map((b) => b.props.accessibilityLabel)).toEqual(["확인하러 가기", "꽃용이에게 말하기"]);
  });
});
