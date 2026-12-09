import { render, screen } from "@testing-library/react-native";
import { PeerSummary } from "./PeerSummary";
import type { PeerSummaryProps } from "./PeerSummary";

const base: PeerSummaryProps = {
  title: "에어팟 프로 2세대",
  tag: "중고 · 내가 파는 중",
  lines: [
    { label: "공개 가격", value: "180,000원" },
    { label: "만날 곳", value: "합정역" },
  ],
  privateNote: "내 최저가는 상대 용이에게 보이지 않아요",
};

describe("PeerSummary", () => {
  test("한 묶음으로 읽는다: 제목, 꼬리표, 줄마다 이름 값, 자물쇠 글", async () => {
    await render(<PeerSummary {...base} />);
    expect(screen.getByLabelText("에어팟 프로 2세대, 중고 · 내가 파는 중, 공개 가격, 180,000원, 만날 곳, 합정역, 내 최저가는 상대 용이에게 보이지 않아요")).toBeTruthy();
  });

  test("서버가 준 줄을 그대로, 순서대로 그린다", async () => {
    await render(<PeerSummary {...base} />);
    expect(screen.getAllByTestId("peer-summary-line")).toHaveLength(2);
    expect(screen.getByText("180,000원")).toBeTruthy();
  });

  test("사진은 있을 때만, 56 모서리 12", async () => {
    const view = await render(<PeerSummary {...base} />);
    expect(screen.queryByTestId("peer-summary-photo")).toBeNull();
    await view.rerender(<PeerSummary {...base} photoUrl="https://example.test/a.jpg" />);
    expect(screen.getByTestId("peer-summary-photo")).toHaveStyle({ width: 56, height: 56, borderRadius: 12 });
  });

  test("자물쇠 줄은 글이 있을 때만", async () => {
    await render(<PeerSummary {...base} privateNote={undefined} />);
    expect(screen.queryByTestId("icon-lock", { includeHiddenElements: true })).toBeNull();
  });

  test("줄 하나만 있어도 그린다", async () => {
    await render(<PeerSummary {...base} lines={[{ label: "만날 곳", value: "합정역" }]} />);
    expect(screen.getAllByTestId("peer-summary-line")).toHaveLength(1);
  });
});
