import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { color } from "../../tokens";
import { PhotoTray } from "./PhotoTray";

describe("PhotoTray", () => {
  test("칸을 가로로 놓는다: 안쪽 위 14, 옆 14, 아래 4, 칸 사이 10", async () => {
    await render(
      <PhotoTray>
        <Text>칸1</Text>
        <Text>칸2</Text>
      </PhotoTray>,
    );
    expect(screen.getByTestId("photo-tray-row")).toHaveStyle({ flexDirection: "row", paddingTop: 14, paddingHorizontal: 14, paddingBottom: 4, gap: 10 });
    expect(screen.getByText("칸1")).toBeTruthy();
    expect(64 * 4 + 10 * 3).toBe(286);
  });

  test("알림이 없으면 줄 자체가 없다", async () => {
    await render(
      <PhotoTray>
        <Text>칸</Text>
      </PhotoTray>,
    );
    expect(screen.queryByTestId("photo-tray-note")).toBeNull();
  });

  test("알림 한 줄: 12 / 17 danger, 왼쪽 14, 나타날 때 한 번 읽는다", async () => {
    await render(
      <PhotoTray note="20MB가 넘는 사진은 보낼 수 없어요.">
        <Text>칸</Text>
      </PhotoTray>,
    );
    const note = screen.getByTestId("photo-tray-note");
    expect(note).toHaveStyle({ fontSize: 12, lineHeight: 17, color: color.danger, paddingHorizontal: 14 });
    expect(note.props.accessibilityLiveRegion).toBe("polite");
    expect(screen.getByText("20MB가 넘는 사진은 보낼 수 없어요.")).toBeTruthy();
  });
});
