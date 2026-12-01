import { render, screen } from "@testing-library/react-native";
import { font } from "./tokens";
import { Text, TextInput } from "./Text";

describe("Text, TextInput", () => {
  test("글꼴은 tokens.json font.family", async () => {
    await render(<Text style={{ fontWeight: "600" }}>글</Text>);
    expect(screen.getByText("글")).toHaveStyle({ fontFamily: font.family, fontWeight: "600" });
  });

  test("입력칸도 같은 글꼴", async () => {
    await render(<TextInput testID="t" />);
    expect(screen.getByTestId("t")).toHaveStyle({ fontFamily: font.family });
  });
});
