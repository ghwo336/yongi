import { render, screen } from "@testing-library/react-native";
import { font } from "./tokens";
import { Text, TextInput, fontFamilyFor } from "./Text";

describe("Text, TextInput", () => {
  test("보통 굵기는 tokens.json font.family 그대로", async () => {
    await render(<Text>글</Text>);
    expect(screen.getByText("글")).toHaveStyle({ fontFamily: font.family });
  });

  test("굵기마다 그 굵기 글꼴 이름을 고른다 (한 파일로 600이 얇게 나오던 문제)", async () => {
    await render(<Text style={{ fontWeight: "600" }}>글</Text>);
    expect(screen.getByText("글")).toHaveStyle({ fontFamily: `${font.family} 600` });
    expect(screen.getByText("글").props.style.fontWeight).toBeUndefined();
  });

  test("다른 글꼴을 직접 주면 건드리지 않는다", async () => {
    await render(<Text style={{ fontFamily: "Menlo", fontWeight: "700" }}>글</Text>);
    expect(screen.getByText("글")).toHaveStyle({ fontFamily: "Menlo" });
  });

  test("입력칸도 같은 글꼴", async () => {
    await render(<TextInput testID="t" />);
    expect(screen.getByTestId("t")).toHaveStyle({ fontFamily: font.family });
  });

  test("fontFamilyFor: bold는 700, normal은 400, 사이 값은 가까운 쪽", () => {
    expect(fontFamilyFor("bold")).toBe(`${font.family} 700`);
    expect(fontFamilyFor("normal")).toBe(font.family);
    expect(fontFamilyFor("500")).toBe(`${font.family} 500`);
    expect(fontFamilyFor("800")).toBe(`${font.family} 700`);
  });
});
