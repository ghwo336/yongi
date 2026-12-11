import { act, fireEvent, render, screen, userEvent } from "@testing-library/react-native";
import { Text } from "react-native";
import { fontFamilyFor } from "../../Text";
import { HIDDEN } from "../../testing";
import { color, motion, radius, species } from "../../tokens";
import { CheckRow } from "../CheckRow";
import { LiveCard } from "./LiveCard";
import { formatElapsed } from "./LiveCard.elapsed";

const base = { icon: "order" as const, title: "점심 들고 오는 중", sub: "주문 서비스, 9,500원" };

describe("formatElapsed", () => {
  test("분:초, 한 시간이 넘으면 시:분:초", () => {
    expect(formatElapsed(12_000)).toBe("0:12");
    expect(formatElapsed(252_000)).toBe("4:12");
    expect(formatElapsed(3_725_000)).toBe("1:02:05");
    expect(formatElapsed(-5)).toBe("0:00");
  });
});

describe("LiveCard", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(1_000_000);
  });
  afterEach(() => jest.useRealTimers());

  test("진행 중: 시간을 부품 안에서 1초마다 센다", async () => {
    await render(<LiveCard {...base} state="waiting" startedAtMs={1_000_000 - 252_000} />);
    expect(screen.getByTestId("live-card-time")).toHaveTextContent("4:12");
    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    expect(screen.getByTestId("live-card-time")).toHaveTextContent("4:15");
    expect(screen.getAllByTestId("pulse-dot", HIDDEN)).toHaveLength(1);
  });

  test("카드 라벨은 제목과 부제뿐이고 시간은 읽지 않는다", async () => {
    await render(<LiveCard {...base} state="paying" startedAtMs={1_000_000} />);
    expect(screen.getByLabelText("점심 들고 오는 중, 주문 서비스, 9,500원")).toBeTruthy();
  });

  test("멈춤: 시간도 점도 없다", async () => {
    await render(<LiveCard {...base} state="paused" startedAtMs={1_000_000} />);
    expect(screen.queryByTestId("live-card-time")).toBeNull();
    expect(screen.queryByTestId("pulse-dot", HIDDEN)).toBeNull();
  });

  test("웹 찾는 중: 꽃색 시간과 점", async () => {
    await render(<LiveCard {...base} icon="globe" state="searching" startedAtMs={Date.now() - 18_000} />);
    expect(screen.getByTestId("live-card-time")).toHaveStyle({ color: species.flower.accent });
    expect(screen.getAllByTestId("pulse-dot", HIDDEN)).toHaveLength(1);
  });

  test("멈춤(stopped)은 시간 없음", async () => {
    await render(<LiveCard {...base} icon="globe" state="stopped" startedAtMs={1_000_000} />);
    expect(screen.queryByTestId("live-card-time")).toBeNull();
    expect(screen.queryByTestId("pulse-dot", HIDDEN)).toBeNull();
  });

  test("action: 안쪽 판 아래 가운데, 높이 40, 글 14/600 회색, 누르면 콜백", async () => {
    const onPress = jest.fn();
    await render(
      <LiveCard {...base} icon="globe" state="searching" startedAtMs={1_000_000} action={{ icon: "stop", label: "멈추기", onPress }}>
        <Text>사이트 줄</Text>
      </LiveCard>,
    );
    const button = screen.getByRole("button", { name: "멈추기" });
    expect(screen.getByTestId("live-card-action")).toHaveStyle({ height: 40, alignSelf: "center" });
    expect(screen.getByText("멈추기")).toHaveStyle({ color: color.muted, fontSize: 14, fontFamily: fontFamilyFor("600") });
    expect(screen.getByTestId("icon-stop", HIDDEN)).toBeTruthy();
    await userEvent.press(button);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("action이 busy면 눌리지 않는다", async () => {
    const onPress = jest.fn();
    await render(<LiveCard {...base} state="searching" action={{ icon: "stop", label: "멈추는 중", onPress, busy: true }} />);
    await userEvent.press(screen.getByRole("button", { name: "멈추는 중" }));
    expect(onPress).not.toHaveBeenCalled();
  });

  test("끝: 걸린 시간 글과 체크, 점 없음, 아래 여백 10", async () => {
    await render(<LiveCard {...base} state="done" doneLabel="6분" />);
    expect(screen.getByText("6분")).toHaveStyle({ color: color.muted });
    expect(screen.getByTestId("icon-check", HIDDEN)).toBeTruthy();
    expect(screen.queryByTestId("pulse-dot", HIDDEN)).toBeNull();
    expect(screen.getByTestId("live-card")).toHaveStyle({ paddingBottom: 10, borderRadius: radius.card });
  });

  test("넘기는 중: 점 셋", async () => {
    await render(<LiveCard {...base} state="handoff" />);
    expect(screen.getAllByTestId("pulse-dot", HIDDEN)).toHaveLength(3);
  });

  test("statusLabel이 있으면 시간 대신 점과 그 글", async () => {
    await render(<LiveCard {...base} state="waiting" startedAtMs={1_000_000} statusLabel="진행 중" />);
    expect(screen.getByText("진행 중")).toHaveStyle({ color: species.flower.accent });
    expect(screen.queryByTestId("live-card-time")).toBeNull();
  });

  test("작게: 상자 40, 안쪽 메모를 흰 판에 그리고 누르면 콜백", async () => {
    const onPress = jest.fn();
    await render(
      <LiveCard {...base} state="paying" compact startedAtMs={1_000_000} inlineNote={<Text>자리 확인하는 중</Text>} onPress={onPress} />,
    );
    expect(screen.getByText("자리 확인하는 중")).toBeTruthy();
    expect(screen.getByTestId("live-card-box", HIDDEN)).toHaveStyle({ width: 40, height: 40 });
    await userEvent.press(screen.getByRole("button", { name: "점심 들고 오는 중, 주문 서비스, 9,500원" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("누를 수 있어도 안쪽 줄은 따로 읽힌다", async () => {
    const onPress = jest.fn();
    await render(
      <LiveCard {...base} state="waiting" onPress={onPress}>
        <CheckRow state="pass" text="가게가 받음" a11yPrefix="확인됨" />
        <CheckRow state="wait" text="만드는 중" a11yPrefix="기다리는 중" />
      </LiveCard>,
    );
    expect(screen.getByLabelText("확인됨, 가게가 받음")).toBeTruthy();
    expect(screen.getByLabelText("기다리는 중, 만드는 중")).toBeTruthy();
    await userEvent.press(screen.getByRole("button", { name: "점심 들고 오는 중, 주문 서비스, 9,500원" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("누를 수 없는 카드의 라벨에는 끝 글과 진행 중 글이 든다", async () => {
    await render(<LiveCard {...base} state="done" doneLabel="다녀옴" />);
    expect(screen.getByLabelText("점심 들고 오는 중, 주문 서비스, 9,500원, 다녀옴")).toBeTruthy();
    await screen.rerender(<LiveCard {...base} state="waiting" statusLabel="진행 중" />);
    expect(screen.getByLabelText("점심 들고 오는 중, 주문 서비스, 9,500원, 진행 중")).toBeTruthy();
  });

  test("시간 글은 고정폭 숫자", async () => {
    await render(<LiveCard {...base} state="waiting" startedAtMs={1_000_000} />);
    expect(screen.getByTestId("live-card-time")).toHaveStyle({ fontVariant: ["tabular-nums"] });
  });

  test("기본 크기에서는 안쪽 메모를 그리지 않고 children은 그대로 그린다", async () => {
    await render(
      <LiveCard {...base} state="waiting" inlineNote={<Text>메모</Text>}>
        <Text>안쪽 줄</Text>
      </LiveCard>,
    );
    expect(screen.queryByText("메모")).toBeNull();
    expect(screen.getByText("안쪽 줄")).toBeTruthy();
  });
});

describe("LiveCard 꼬리표 (DR-50/51)", () => {
  test("tag가 있으면 점과 시간 대신 꼬리표만 보이고 읽는 글에 들어간다", async () => {
    await render(<LiveCard icon="order" title="자전거 거래" sub="상대 용이와 건네는 중" state="waiting" startedAtMs={Date.now() - 5000} tag="멈춤" />);
    expect(screen.getByText("멈춤")).toBeTruthy();
    expect(screen.queryByTestId("live-card-time")).toBeNull();
    expect(screen.getByLabelText("자전거 거래, 상대 용이와 건네는 중, 멈춤")).toBeTruthy();
  });

  test("누를 수 있는 카드는 머리 줄에만 덮개 6% (안쪽 모서리 14), 카드는 줄지 않는다 (DR-92)", async () => {
    await render(<LiveCard {...base} state="paying" onPress={() => undefined} />);
    expect(screen.getByTestId("press-overlay")).toHaveStyle({ opacity: 0, backgroundColor: color.pressOverlay, borderTopLeftRadius: 14, borderBottomRightRadius: 14 });
    await fireEvent(screen.getByTestId("live-card-head"), "pressIn");
    expect(screen.getByTestId("press-overlay")).toHaveStyle({ opacity: 1 });
    expect(screen.getByTestId("live-card")).not.toHaveStyle({ transform: [{ scale: motion.press.scale }] });
    await fireEvent(screen.getByTestId("live-card-head"), "pressOut");
    expect(screen.getByTestId("press-overlay")).toHaveStyle({ opacity: 0 });
  });

  test("누를 수 없는 카드에는 덮개가 없다", async () => {
    await render(<LiveCard {...base} state="paying" />);
    expect(screen.queryByTestId("press-overlay")).toBeNull();
  });
});

describe("LiveCard footerAction (용이끼리 짧은 카드, DR-88)", () => {
  test("맨 아래 글자 버튼과 꺾쇠: 누르면 부른다, 끝난 카드에도 남는다", async () => {
    const onPress = jest.fn();
    const view = await render(<LiveCard icon="tag" title="별용이와 이야기 중" state="waiting" statusLabel="진행 중" footerAction={{ label: "이야기 보기", onPress }} />);
    await userEvent.press(screen.getByRole("button", { name: "이야기 보기" }));
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("live-card-footer-action")).toHaveStyle({ height: 40 });
    expect(screen.getByTestId("icon-chevron", { hidden: true })).toBeTruthy();
    await view.rerender(<LiveCard icon="tag" title="별용이와 이야기" state="done" doneLabel="끝남" footerAction={{ label: "이야기 보기", onPress }} />);
    expect(screen.getByRole("button", { name: "이야기 보기" })).toBeTruthy();
  });

  test("없으면 그리지 않는다", async () => {
    await render(<LiveCard icon="tag" title="별용이와 이야기 중" state="waiting" statusLabel="진행 중" />);
    expect(screen.queryByTestId("live-card-footer-action")).toBeNull();
  });

  test("끝남 접힌 모양 (DR-95): 오른쪽 끝남 12 muted, 한 줄 이유 13 muted, 점 없음, 이야기 보기 높이 36, 합의만 체크", async () => {
    await render(<LiveCard state="done" icon="tag" title="별용이와 이야기 끝" sub="에어팟 프로 2세대" doneLabel="끝남" ended={{ text: "가격이 맞아 거래 카드로 넘어갔어요", good: true }} footerAction={{ label: "이야기 보기", onPress: jest.fn() }} />);
    expect(screen.getByTestId("live-card-ended-label")).toHaveStyle({ fontSize: 12, color: color.muted });
    expect(screen.getByText("가격이 맞아 거래 카드로 넘어갔어요")).toHaveStyle({ fontSize: 13, color: color.muted });
    expect(screen.queryByTestId("pulse-dots")).toBeNull();
    expect(screen.getByTestId("live-card")).toHaveStyle({ gap: 2 });
    expect(screen.getByTestId("live-card-footer-action")).toHaveStyle({ height: 36 });
    expect(screen.getByTestId("icon-check", HIDDEN)).toBeTruthy();
    await render(<LiveCard state="done" icon="tag" title="별용이와 이야기 끝" doneLabel="끝남" ended={{ text: "가격이 안 맞아 이야기를 마쳤어요" }} />);
    expect(screen.queryByTestId("icon-check", HIDDEN)).toBeNull();
  });
});

describe("LiveCard 종류 꼬리표 (DR-110)", () => {
  test("제목 앞 흰 바탕 KindTag, 읽기 맨 앞, 제목 한 줄", async () => {
    await render(<LiveCard {...base} state="paying" compact kindTag="주문" startedAtMs={1_000_000} onPress={jest.fn()} />);
    expect(screen.getByTestId("kind-tag")).toHaveStyle({ backgroundColor: color.bg, borderColor: color.line });
    expect(screen.getByText("점심 들고 오는 중").props.numberOfLines).toBe(1);
    expect(screen.getByRole("button", { name: "주문, 점심 들고 오는 중, 주문 서비스, 9,500원" })).toBeTruthy();
  });

  test("없으면 꼬리표가 없다", async () => {
    await render(<LiveCard {...base} state="paying" compact startedAtMs={1_000_000} />);
    expect(screen.queryByTestId("kind-tag")).toBeNull();
  });
});
