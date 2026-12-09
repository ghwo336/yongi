import { render, screen, userEvent } from "@testing-library/react-native";
import { color } from "../../tokens";
import { PeerThreadRow } from "./PeerThreadRow";
import type { PeerThreadRowProps } from "./PeerThreadRow";

const base: PeerThreadRowProps = {
  theirs: { name: "별용이", species: "star" },
  mine: { species: "flower" },
  kindLabel: "중고 · 파는 중",
  title: "에어팟 프로 2세대 · 합정역",
  lastMessage: "별용이: 목요일 저녁 7시, 합정역 괜찮을까요?",
  timeLabel: "방금",
  status: "talking",
  statusLabel: "이야기 중",
  onPress: () => undefined,
};

describe("PeerThreadRow", () => {
  test("줄 하나가 버튼 하나로 읽힌다: 이름, 종류, 제목, 마지막 말, 상태", async () => {
    await render(<PeerThreadRow {...base} />);
    expect(screen.getByRole("button", { name: "별용이, 중고 · 파는 중, 에어팟 프로 2세대 · 합정역, 별용이: 목요일 저녁 7시, 합정역 괜찮을까요?, 이야기 중" })).toBeTruthy();
  });

  test("제목 줄은 서버가 준 글 그대로 (만날 곳 포함)", async () => {
    await render(<PeerThreadRow {...base} />);
    expect(screen.getByText("에어팟 프로 2세대 · 합정역")).toBeTruthy();
  });

  test("누르면 부른다", async () => {
    const onPress = jest.fn();
    await render(<PeerThreadRow {...base} onPress={onPress} />);
    await userEvent.press(screen.getByTestId("peer-thread-row"));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("이야기 중은 회색 (꽃색 아님), 점이 있다", async () => {
    await render(<PeerThreadRow {...base} />);
    expect(screen.getByText("이야기 중")).toHaveStyle({ color: color.muted });
    expect(screen.getByTestId("pulse-dots", { hidden: true })).toBeTruthy();
    expect(screen.queryByTestId("peer-thread-row-needs")).toBeNull();
  });

  test("내 확인 필요는 내 종의 꽃색 글과 연한 바탕", async () => {
    await render(<PeerThreadRow {...base} status="needs_you" statusLabel="내 확인 필요" />);
    expect(screen.getByText("내 확인 필요")).toHaveStyle({ color: "#B03A64" });
    expect(screen.getByTestId("peer-thread-row-needs")).toHaveStyle({ backgroundColor: "#FBE6EE" });
  });

  test("거래했어요는 good 체크, 끝남은 회색 글. 줄을 흐리게 하지 않는다", async () => {
    await render(<PeerThreadRow {...base} status="done_deal" statusLabel="거래했어요" />);
    expect(screen.getByText("거래했어요")).toHaveStyle({ color: color.good });
    expect(screen.getByTestId("icon-check", { hidden: true })).toBeTruthy();
    expect(screen.getByTestId("peer-thread-row")).not.toHaveStyle({ opacity: 0.55 });
  });

  test("아래 선은 last가 아닐 때만", async () => {
    const view = await render(<PeerThreadRow {...base} />);
    expect(screen.getByTestId("peer-thread-row")).toHaveStyle({ borderBottomWidth: 1 });
    await view.rerender(<PeerThreadRow {...base} last />);
    expect(screen.getByTestId("peer-thread-row")).toHaveStyle({ borderBottomWidth: 0 });
  });

  test("누름 덮개는 ink 6%, 보이지 않는 채로 시작하고 누르면 켜진다 (줄 전체)", async () => {
    const view = await render(<PeerThreadRow {...base} />);
    expect(screen.getByTestId("peer-thread-row-overlay")).toHaveStyle({ backgroundColor: color.pressOverlay, opacity: 0 });
    await view.unmount();
    await render(<PeerThreadRow {...base} pressed />);
    expect(screen.getByTestId("peer-thread-row-overlay")).toHaveStyle({ opacity: 1 });
  });

  test("마지막 말은 한 줄 말줄임", async () => {
    await render(<PeerThreadRow {...base} lastMessage={"가".repeat(200)} />);
    expect(screen.getByTestId("peer-thread-row-last").props.numberOfLines).toBe(1);
  });
});
