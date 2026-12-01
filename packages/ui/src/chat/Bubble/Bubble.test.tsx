import { render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { color, species } from "../../tokens";
import { Bubble } from "./Bubble";

describe("Bubble", () => {
  test("나는 오른쪽 accent 바탕 흰 글자", async () => {
    await render(<Bubble from="me" text="점심 시켜 줘" speakerLabel="나" />);
    expect(screen.getByTestId("bubble")).toHaveStyle({ backgroundColor: species.flower.accent });
    expect(screen.getByText("점심 시켜 줘")).toHaveStyle({ color: color.bg });
  });

  test("용이는 왼쪽 surface 바탕", async () => {
    await render(<Bubble from="yongi" text="안녕하세용" speakerLabel="꽃용이" />);
    expect(screen.getByTestId("bubble")).toHaveStyle({ backgroundColor: color.surface });
  });

  test("읽을 때 speakerLabel이 앞에 붙는다", async () => {
    await render(<Bubble from="yongi" text="안녕하세용" speakerLabel="꽃용이" />);
    expect(screen.getByLabelText("꽃용이: 안녕하세용")).toBeTruthy();
  });

  test("글을 그대로 보인다 (마크다운 안 함)", async () => {
    await render(<Bubble from="yongi" text="**굵게** 아님" speakerLabel="꽃용이" />);
    expect(screen.getByText("**굵게** 아님")).toBeTruthy();
  });

  test("안에 부품과 아래 작은 글", async () => {
    await render(
      <Bubble from="me" text="가" speakerLabel="나" footnote="가게에 전했어요">
        <Text>부품</Text>
      </Bubble>,
    );
    expect(screen.getByText("부품")).toBeTruthy();
    expect(screen.getByText("가게에 전했어요")).toHaveStyle({ fontSize: 12, color: color.muted });
  });
});
