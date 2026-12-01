import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { OnboardingHero } from "./OnboardingHero";

describe("OnboardingHero", () => {
  test("두 줄 제목이 header, 두 줄 설명", async () => {
    await render(<OnboardingHero title={["말로 시키면", "용이가 다녀와요"]} desc={["첫 줄", "둘째 줄"]} />);
    expect(screen.getByRole("header")).toHaveTextContent("말로 시키면 용이가 다녀와요");
    expect(screen.getByText("첫 줄\n둘째 줄")).toBeTruthy();
  });

  test("용이 셋을 그린다", async () => {
    await render(<OnboardingHero title={["가", "나"]} desc={["다", "라"]} />);
    expect(screen.getAllByTestId("yongi-avatar", HIDDEN)).toHaveLength(3);
  });
});
