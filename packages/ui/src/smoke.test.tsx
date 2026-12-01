import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

test("smoke", async () => {
  await render(<Text>hello</Text>);
  expect(screen.getByText("hello")).toBeTruthy();
});
