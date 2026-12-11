import { render, screen, userEvent } from "@testing-library/react-native";
import { fontFamilyFor } from "../../Text";
import { color, species } from "../../tokens";
import { ErrandRow } from "./ErrandRow";

const base = { icon: "order" as const, title: "점심, 김밥 외 1개", sub: "주문 서비스", amount: "9,500원", status: { label: "다녀옴", tone: "muted" as const } };

describe("ErrandRow", () => {
  test("누르면 콜백, 이름 금액 상태로 읽힌다", async () => {
    const onPress = jest.fn();
    await render(<ErrandRow {...base} onPress={onPress} />);
    await userEvent.press(screen.getByRole("button", { name: "점심, 김밥 외 1개, 9,500원, 다녀옴" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  test("못 감: 금액 취소선과 회색, 상태는 danger", async () => {
    await render(<ErrandRow {...base} struck status={{ label: "못 감", tone: "danger" }} onPress={jest.fn()} />);
    expect(screen.getByText("9,500원")).toHaveStyle({ textDecorationLine: "line-through", color: color.muted });
    expect(screen.getByText("못 감")).toHaveStyle({ color: color.danger });
  });

  test("하는 중: 금액이 없으면 금액을 그리지 않는다", async () => {
    await render(<ErrandRow {...base} amount={undefined} status={{ label: "하는 중", tone: "accent" }} onPress={jest.fn()} />);
    expect(screen.queryByText("9,500원")).toBeNull();
    expect(screen.getByRole("button", { name: "점심, 김밥 외 1개, 하는 중" })).toBeTruthy();
  });

  test("환불됨 꼬리표 (DR-72): 12/600 good, goodTint 바탕, 모서리 8, 금액은 muted 취소선, 읽기에 포함", async () => {
    await render(<ErrandRow icon="order" title="김밥 두 줄" sub="s" amount="9,000원" amountTag="환불됨" status={{ label: "취소됨", tone: "muted" }} onPress={() => undefined} />);
    expect(screen.getByTestId("errand-amount-tag")).toHaveStyle({ fontSize: 12, color: color.good, backgroundColor: color.goodTint, borderRadius: 8 });
    expect(screen.getByText("9,000원")).toHaveStyle({ color: color.muted, textDecorationLine: "line-through" });
    expect(screen.getByRole("button", { name: "김밥 두 줄, 9,000원, 환불됨" })).toBeTruthy();
    expect(screen.queryByText("취소됨")).toBeNull(); // DR-100: 환불됨이면 취소됨은 뺀다
  });

  test("돈이 나가지 않고 취소만 됐으면 금액 없이 muted 취소됨 하나 (DR-100)", async () => {
    await render(<ErrandRow icon="order" title="김밥 두 줄" sub="s" status={{ label: "취소됨", tone: "muted" }} onPress={() => undefined} />);
    expect(screen.getAllByText("취소됨")).toHaveLength(1);
    expect(screen.queryByTestId("errand-amount-tag")).toBeNull();
    expect(screen.getByRole("button", { name: "김밥 두 줄, 취소됨" })).toBeTruthy();
  });
});

describe("ErrandRow 중고 줄 (DR-110)", () => {
  test("종류 꼬리표가 제목 앞에 있고 읽기 맨 앞에 온다. 제목과 설명은 한 줄", async () => {
    await render(<ErrandRow icon="tag" kindLabel="중고 팔기" title="에어팟 프로 2세대" sub="별용이와 흥정 중 · 상대 80,000원" amount="95,000원" status={{ label: "흥정 중", tone: "muted", shape: "dot" }} onPress={jest.fn()} />);
    expect(screen.getByTestId("kind-tag")).toBeTruthy();
    expect(screen.getByText("중고 팔기")).toBeTruthy();
    expect(screen.getByText("에어팟 프로 2세대").props.numberOfLines).toBe(1);
    expect(screen.getByText("별용이와 흥정 중 · 상대 80,000원").props.numberOfLines).toBe(1);
    expect(screen.getByRole("button", { name: "중고 팔기, 에어팟 프로 2세대, 95,000원, 흥정 중" })).toBeTruthy();
  });

  test("점 꼬리표: 12/600 muted, 알약 꼬리표: 꽃색 글 + 연한 바탕 모서리 8", async () => {
    await render(<ErrandRow icon="tag" kindLabel="중고 팔기" title="t" sub="s" status={{ label: "찾는 중", tone: "muted", shape: "dot" }} onPress={jest.fn()} />);
    expect(screen.getByTestId("errand-status-dot")).toBeTruthy();
    expect(screen.getByText("찾는 중")).toHaveStyle({ fontSize: 12, fontFamily: fontFamilyFor("600"), color: color.muted });
    await render(<ErrandRow icon="tag" title="t" sub="s" status={{ label: "내 확인 필요", tone: "accent", shape: "pill" }} onPress={jest.fn()} />);
    expect(screen.getByTestId("errand-status-pill")).toHaveStyle({ borderRadius: 8, backgroundColor: species.flower.accentTint });
    expect(screen.getByText("내 확인 필요")).toHaveStyle({ color: species.flower.accent, fontFamily: fontFamilyFor("600") });
  });

  test("사진이 있으면 사진 44 모서리 12, 없으면 아이콘 상자", async () => {
    await render(<ErrandRow icon="tag" title="t" sub="s" thumbUrl="https://x.test/p.jpg" status={{ label: "거래 중", tone: "muted" }} onPress={jest.fn()} />);
    expect(screen.getByTestId("errand-thumb")).toHaveStyle({ width: 44, height: 44, borderRadius: 12 });
    await render(<ErrandRow icon="search" title="t" sub="s" status={{ label: "거래 중", tone: "muted" }} onPress={jest.fn()} />);
    expect(screen.queryByTestId("errand-thumb")).toBeNull();
  });
});
