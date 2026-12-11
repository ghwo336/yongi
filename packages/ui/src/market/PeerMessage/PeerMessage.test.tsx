import { render, screen } from "@testing-library/react-native";
import { makeTheme } from "../../base/theme";
import { color } from "../../tokens";
import { PeerMessage } from "./PeerMessage";

const base = { text: "정품 맞나요?", mineSpecies: "flower", theirsSpecies: "star" } as const;

describe("PeerMessage", () => {
  test("상대 말은 왼쪽, 상대 종 연한 바탕", async () => {
    await render(<PeerMessage {...base} from="theirs" name="별용이" />);
    expect(screen.getByTestId("peer-message")).toHaveStyle({ alignSelf: "flex-start" });
    expect(screen.getByText("정품 맞나요?").parent?.parent).toBeTruthy();
    expect(screen.getByLabelText("별용이: 정품 맞나요?")).toBeTruthy();
  });

  test("내 용이 말은 오른쪽, 내 종 연한 바탕", async () => {
    await render(<PeerMessage {...base} from="mine" name="꽃용이" />);
    expect(screen.getByTestId("peer-message")).toHaveStyle({ alignSelf: "flex-end" });
    const bubble = screen.getByText("정품 맞나요?").parent;
    expect(bubble).toHaveStyle({ backgroundColor: makeTheme("flower").accentTint });
  });

  test("상대 말 바탕은 상대 종 색", async () => {
    await render(<PeerMessage {...base} from="theirs" />);
    expect(screen.getByText("정품 맞나요?").parent).toHaveStyle({ backgroundColor: makeTheme("star").accentTint });
  });

  test("이름이 없으면 이름 줄을 그리지 않고 글만 읽는다", async () => {
    await render(<PeerMessage {...base} from="theirs" />);
    expect(screen.getByLabelText("정품 맞나요?")).toBeTruthy();
    expect(screen.queryByText("별용이")).toBeNull();
  });

  test("글은 카드 안 13/19, 이야기 화면(full) 15/22. 안쪽 9 13, 모서리 16", async () => {
    const view = await render(<PeerMessage {...base} from="theirs" />);
    expect(screen.getByText("정품 맞나요?")).toHaveStyle({ fontSize: 13, lineHeight: 19 });
    expect(screen.getByText("정품 맞나요?").parent).toHaveStyle({ paddingVertical: 9, paddingHorizontal: 13, borderRadius: 16 });
    await view.rerender(<PeerMessage {...base} from="theirs" size="full" />);
    expect(screen.getByText("정품 맞나요?")).toHaveStyle({ fontSize: 15, lineHeight: 22 });
  });
});

describe("PeerMessage 제시가 칩 (DR-109)", () => {
  test("말풍선 안 아래 흰 칩, 값은 읽기에 붙는다, 지금 제시는 흐리지 않다", async () => {
    await render(<PeerMessage {...base} from="theirs" name="별용이" text="그럼 바로 살게요." offer={{ price: "85,000원" }} />);
    expect(screen.getByText("85,000원")).toBeTruthy();
    expect(screen.getByTestId("peer-message-offer", { includeHiddenElements: true })).toHaveStyle({ backgroundColor: color.bg, borderRadius: 10, marginTop: 6, paddingHorizontal: 9, paddingVertical: 3 });
    expect(screen.getByTestId("peer-message-offer", { includeHiddenElements: true })).not.toHaveStyle({ opacity: 0.5 });
    expect(screen.getByLabelText("별용이: 그럼 바로 살게요., 85,000원")).toBeTruthy();
  });

  test("지난 제시는 투명도 0.5, 칩이 없으면 그리지 않는다", async () => {
    await render(<PeerMessage {...base} from="mine" offer={{ price: "90,000원", past: true }} />);
    expect(screen.getByTestId("peer-message-offer", { includeHiddenElements: true })).toHaveStyle({ opacity: 0.5 });
    await render(<PeerMessage {...base} from="mine" />);
    expect(screen.queryByTestId("peer-message-offer", { includeHiddenElements: true })).toBeNull();
  });
});
