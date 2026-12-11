import { render, screen } from "@testing-library/react-native";
import { fontFamilyFor } from "../../Text";
import { color } from "../../tokens";
import { KindTag } from "./KindTag";

describe("KindTag", () => {
  test("글을 읽고, 선 1 line 모서리 6 바탕 없음", async () => {
    await render(<KindTag label="중고 팔기" />);
    expect(screen.getByText("중고 팔기")).toHaveStyle({ fontSize: 11, lineHeight: 16, fontFamily: fontFamilyFor("600"), color: color.muted });
    expect(screen.getByTestId("kind-tag")).toHaveStyle({ borderWidth: 1, borderColor: color.line, borderRadius: 6, paddingHorizontal: 5 });
    expect(screen.getByTestId("kind-tag")).not.toHaveStyle({ backgroundColor: color.bg });
  });

  test("진행 카드 안에서는 흰 바탕", async () => {
    await render(<KindTag label="예약" onSurface />);
    expect(screen.getByTestId("kind-tag")).toHaveStyle({ backgroundColor: color.bg });
  });
});
