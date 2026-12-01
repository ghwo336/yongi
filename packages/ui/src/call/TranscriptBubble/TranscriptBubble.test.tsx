import { render, screen } from "@testing-library/react-native";
import { color, species } from "../../tokens";
import { MAX_WIDTH } from "./TranscriptBubble.styles";
import { TranscriptBubble } from "./TranscriptBubble";

describe("TranscriptBubble", () => {
  test("용이 쪽: 오른쪽, 연한 꽃색, 화자 접두로 읽힌다", async () => {
    await render(<TranscriptBubble side="yongi" text="와인 한 병 가져가도 될까요?" speakerLabel="꽃용이" />);
    expect(screen.getByTestId("transcript-bubble")).toHaveStyle({ alignSelf: "flex-end", backgroundColor: species.flower.accentTint });
    expect(screen.getByLabelText("꽃용이: 와인 한 병 가져가도 될까요?")).toBeTruthy();
  });

  test("상대 쪽: 왼쪽, 회색", async () => {
    await render(<TranscriptBubble side="other" text="네, 말씀하세요." speakerLabel="상대" />);
    expect(screen.getByTestId("transcript-bubble")).toHaveStyle({ alignSelf: "flex-start", backgroundColor: color.surface });
    expect(screen.getByLabelText("상대: 네, 말씀하세요.")).toBeTruthy();
  });

  test("긴 글은 최대 폭 안에서 줄을 바꾼다, 가린 값은 그대로", async () => {
    await render(<TranscriptBubble side="yongi" text="예약번호 [예약번호] 확인해 주세요" speakerLabel="꽃용이" />);
    expect(screen.getByTestId("transcript-bubble")).toHaveStyle({ maxWidth: MAX_WIDTH });
    expect(screen.getByText("예약번호 [예약번호] 확인해 주세요")).toBeTruthy();
  });
});
