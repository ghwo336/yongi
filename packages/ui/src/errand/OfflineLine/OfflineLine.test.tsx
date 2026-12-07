import { render, screen } from "@testing-library/react-native";
import { OfflineLine } from "./OfflineLine";

describe("OfflineLine", () => {
  test("글을 그린다", async () => {
    await render(<OfflineLine text="값은 마루 체인에 안전하게 묶여 있어요" />);
    expect(screen.getByText("값은 마루 체인에 안전하게 묶여 있어요")).toBeTruthy();
    expect(screen.getByTestId("offline-line")).toBeTruthy();
  });
});
