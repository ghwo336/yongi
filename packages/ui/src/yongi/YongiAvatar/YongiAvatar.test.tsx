import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color, species } from "../../tokens";
import { SPECIES_ART } from "./YongiAvatar.art";
import { YongiAvatar } from "./YongiAvatar";

const avatar = () => screen.getByTestId("yongi-avatar", HIDDEN);

describe("YongiAvatar", () => {
  test("네 종의 그림이 모두 있다", () => {
    expect(Object.keys(SPECIES_ART).sort()).toEqual(["flower", "forest", "star", "water"]);
  });

  test.each(["forest", "water", "flower", "star"] as const)("%s 그려진다", async (name) => {
    await render(<YongiAvatar species={name} size={64} />);
    expect(avatar()).toBeTruthy();
  });

  test("뒤 원 없음은 그림 크기 그대로", async () => {
    await render(<YongiAvatar species="flower" size={64} />);
    expect(avatar().props.accessible).toBe(false);
  });

  test("꽃색 연한 원: 그림 88, 바깥 원 120, 종 색", async () => {
    await render(<YongiAvatar species="flower" size={88} backdrop="tint" />);
    expect(avatar()).toHaveStyle({ width: 120, height: 120, borderRadius: 60, backgroundColor: species.flower.accentTint });
  });

  test("테두리 원: 바깥 56, 테두리 line", async () => {
    await render(<YongiAvatar species="flower" size={56} backdrop="ring" />);
    expect(avatar()).toHaveStyle({ width: 56, height: 56, borderColor: color.line, backgroundColor: color.bg });
  });

  test("회색 원", async () => {
    await render(<YongiAvatar species="flower" size={76} backdrop="surface" />);
    expect(avatar()).toHaveStyle({ backgroundColor: color.surface });
  });

  test("흐림은 투명도 0.55", async () => {
    await render(<YongiAvatar species="flower" size={76} dim />);
    expect(avatar()).toHaveStyle({ opacity: 0.55 });
  });
});
