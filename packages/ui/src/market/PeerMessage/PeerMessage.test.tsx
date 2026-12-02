import { render, screen } from "@testing-library/react-native";
import { makeTheme } from "../../base/theme";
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
});
