import { render, screen, userEvent } from "@testing-library/react-native";
import { fontFamilyFor } from "../../Text";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { PeerThreadRow, PeerWaitingRow } from "./PeerThreadRow";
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

  test("팔았어요, 샀어요는 good 체크 + good 600 글. 줄을 흐리게 하지 않는다", async () => {
    for (const [status, label] of [["sold", "팔았어요"], ["bought", "샀어요"]] as const) {
      const view = await render(<PeerThreadRow {...base} status={status} statusLabel={label} />);
      expect(screen.getByText(label)).toHaveStyle({ color: color.good, fontSize: 12, fontFamily: fontFamilyFor("600") });
      expect(screen.getByTestId("icon-check", { hidden: true })).toBeTruthy();
      expect(screen.getByTestId("peer-thread-row")).not.toHaveStyle({ opacity: 0.55 });
      await view.unmount();
    }
  });

  test("거래 중, 확인 중, 안 맞았어요, 이야기가 끝났어요는 회색 600 글 (체크도 꽃색도 없다, DR-93)", async () => {
    for (const [status, label] of [["trading", "거래 중"], ["checking", "확인 중"], ["mismatch", "안 맞았어요"], ["closed", "이야기가 끝났어요"], ["refunded", "환불됐어요"]] as const) {
      const view = await render(<PeerThreadRow {...base} status={status} statusLabel={label} />);
      expect(screen.getByText(label)).toHaveStyle({ color: color.muted, fontSize: 12, fontFamily: fontFamilyFor("600") });
      expect(screen.queryByTestId("icon-check", { hidden: true })).toBeNull();
      expect(screen.queryByTestId("peer-thread-row-needs")).toBeNull();
      expect(screen.queryByTestId("pulse-dots", { hidden: true })).toBeNull();
      await view.unmount();
    }
  });

  test("꽃색은 내 확인 필요에만 쓴다 (나머지 일곱 꼬리표에는 꽃색 글이 없다)", async () => {
    const accent = "#B03A64";
    for (const status of ["talking", "trading", "checking", "sold", "bought", "mismatch", "closed", "refunded"] as const) {
      const view = await render(<PeerThreadRow {...base} status={status} statusLabel="꼬리표" />);
      expect(screen.getByText("꼬리표")).not.toHaveStyle({ color: accent });
      await view.unmount();
    }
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

describe("PeerThreadRow 흥정 중, 상대 찾는 중 (DR-109, DR-111)", () => {
  test("흥정 중은 이야기 중과 같은 회색 점 + 회색 600 글", async () => {
    await render(<PeerThreadRow {...base} status="haggling" statusLabel="흥정 중" />);
    expect(screen.getByText("흥정 중")).toHaveStyle({ color: color.muted, fontFamily: fontFamilyFor("600") });
    expect(screen.queryByTestId("peer-thread-row-needs")).toBeNull();
  });

  test("상대 찾는 중 줄: 사진, 제목, N일째, 둘째 줄, 점 꼬리표. 마지막 말 줄은 없다", async () => {
    const onPress = jest.fn();
    await render(<PeerWaitingRow mine={{ species: "flower" }} photoUrl="https://x.test/p.jpg" title="캠핑 의자 2개" sub="중고 팔기 · 40,000원" timeLabel="2일째" statusLabel="상대 찾는 중" onPress={onPress} />);
    expect(screen.getByTestId("peer-waiting-row-photo", HIDDEN)).toHaveStyle({ width: 44, height: 44, borderRadius: 12 });
    expect(screen.queryByTestId("peer-thread-row-last")).toBeNull();
    expect(screen.getByText("상대 찾는 중")).toHaveStyle({ color: color.muted });
    await userEvent.press(screen.getByRole("button", { name: "캠핑 의자 2개, 중고 팔기 · 40,000원, 2일째, 상대 찾는 중" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("사진이 없는 구하기는 회색 search 상자", async () => {
    await render(<PeerWaitingRow mine={{ species: "flower" }} title="닌텐도 스위치 OLED" sub="중고 구하기 · 30만 원까지" timeLabel="5일째" statusLabel="상대 찾는 중" onPress={jest.fn()} />);
    expect(screen.getByTestId("peer-waiting-row-search", HIDDEN)).toHaveStyle({ backgroundColor: color.surface });
    expect(screen.queryByTestId("peer-waiting-row-photo", HIDDEN)).toBeNull();
  });
});
