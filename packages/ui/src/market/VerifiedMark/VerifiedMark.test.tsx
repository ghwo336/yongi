import { fontFamilyFor } from "../../Text";
import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { VerifiedMark } from "./VerifiedMark";

describe("VerifiedMark", () => {
  test("글을 12 / 600 회색으로 읽는다", async () => {
    await render(<VerifiedMark label="본인 인증됨" />);
    expect(screen.getByText("본인 인증됨")).toHaveStyle({ fontSize: 12, fontFamily: fontFamilyFor("600"), color: color.muted });
  });

  test("방패 아이콘 13은 장식", async () => {
    await render(<VerifiedMark label="가" />);
    expect(screen.getByTestId("icon-shield", HIDDEN).props.width).toBe(13);
  });
});
