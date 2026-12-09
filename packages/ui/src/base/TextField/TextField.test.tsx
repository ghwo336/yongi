import { fontFamilyFor } from "../../Text";
import { AccessibilityInfo, Platform } from "react-native";
import { fireEvent, render, screen } from "@testing-library/react-native";
import { color, size } from "../../tokens";
import { TextField } from "./TextField";

describe("TextField", () => {
  test("라벨과 입력이 이어진다", async () => {
    await render(<TextField label="이름" value="꽃용이" onChangeText={() => undefined} />);
    expect(screen.getByLabelText("이름")).toHaveDisplayValue("꽃용이");
    expect(screen.getByText("이름")).toBeTruthy();
  });

  test("글을 바꾸면 onChangeText", async () => {
    const onChangeText = jest.fn();
    await render(<TextField label="이름" value="" onChangeText={onChangeText} />);
    await fireEvent.changeText(screen.getByLabelText("이름"), "물용이");
    expect(onChangeText).toHaveBeenCalledWith("물용이");
  });

  test("도움말을 그린다", async () => {
    await render(<TextField label="가" value="" onChangeText={() => undefined} help="지금까지 20,000원 씀" />);
    expect(screen.getByText("지금까지 20,000원 씀")).toBeTruthy();
  });

  test("오류: 테두리 1.5 danger, 아래 danger 글, 읽어 준다", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    await render(<TextField label="가" value="1" onChangeText={() => undefined} error="클 수 없어요" help="도움말" />);
    expect(screen.getByLabelText("가")).toHaveStyle({ borderWidth: 1.5, borderColor: color.danger });
    expect(screen.getByText("클 수 없어요")).toHaveStyle({ color: color.danger });
    expect(screen.queryByText("도움말")).toBeNull();
    expect(announce).toHaveBeenCalledWith("클 수 없어요");
    announce.mockRestore();
  });

  test("invalid: 글 없이 danger 테두리만", async () => {
    await render(<TextField label="가" value="1" onChangeText={() => undefined} help="도움말" invalid />);
    expect(screen.getByLabelText("가")).toHaveStyle({ borderWidth: 1.5, borderColor: color.danger });
    expect(screen.getByText("도움말")).toBeTruthy();
  });

  test("키보드 종류: 기본은 글자, tel은 전화번호 자판", async () => {
    await render(<TextField label="전화번호" value="" onChangeText={() => undefined} keyboard="tel" />);
    expect(screen.getByLabelText("전화번호").props.keyboardType).toBe("phone-pad");
    await render(<TextField label="이름" value="" onChangeText={() => undefined} />);
    expect(screen.getByLabelText("이름").props.keyboardType).toBe("default");
  });

  test("여러 줄은 라벨을 그리지 않고 접근성 라벨은 label", async () => {
    await render(<TextField label="자세히" value="" onChangeText={() => undefined} multiline placeholder="적어 주세요" />);
    expect(screen.queryByText("자세히")).toBeNull();
    expect(screen.getByLabelText("자세히")).toBeTruthy();
    expect(screen.getByPlaceholderText("적어 주세요")).toBeTruthy();
  });

  test("입력칸 높이는 토큰 inputHeight", async () => {
    await render(<TextField label="가" value="" onChangeText={() => undefined} />);
    expect(screen.getByLabelText("가")).toHaveStyle({ height: size.inputHeight });
  });

  test("Android는 오류를 announce하지 않고 live region만", async () => {
    const restore = jest.replaceProperty(Platform, "OS", "android");
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    await render(<TextField label="가" value="1" onChangeText={() => undefined} error="안 돼요" />);
    expect(announce).not.toHaveBeenCalled();
    expect(screen.getByText("안 돼요").props.accessibilityLiveRegion).toBe("polite");
    announce.mockRestore();
    restore.restore();
  });

  test("여러 줄은 1짜리 테두리가 없다 (오류일 때만 1.5)", async () => {
    await render(<TextField label="자세히" value="" onChangeText={() => undefined} multiline />);
    expect(screen.getByLabelText("자세히")).toHaveStyle({ borderWidth: 0 });
    await render(<TextField label="자세히" value="" onChangeText={() => undefined} multiline error="안 돼요" />);
    expect(screen.getByLabelText("자세히")).toHaveStyle({ borderWidth: 1.5 });
  });

  test("날짜 칸의 글자는 17, 600", async () => {
    await render(<TextField label="끝나는 날" value="12월 7일까지" onChangeText={() => undefined} kind="date" />);
    expect(screen.getByLabelText("끝나는 날")).toHaveStyle({ fontSize: 17, fontFamily: fontFamilyFor("600")});
  });

  test("disabled: 글 #A3A9B0, 입력 못 함, 초점 모양 없음", async () => {
    await render(<TextField label="가게" value="강남 화로" onChangeText={() => undefined} disabled />);
    const input = screen.getByTestId("text-field-text");
    expect(input.props.editable).toBe(false);
    expect(input).toHaveStyle({ color: color.chevron, backgroundColor: color.surface });
    await fireEvent(input, "focus");
    expect(screen.getByTestId("text-field-text")).toHaveStyle({ backgroundColor: color.surface });
  });

  test("grow: 라벨과 도움말을 그리고 칸은 남은 높이를 채운다", async () => {
    await render(
      <TextField label="사람 › 가족 › 엄마" value="글" onChangeText={() => undefined} multiline grow help="여기 적힌 대로 기억해요." />,
    );
    expect(screen.getByText("사람 › 가족 › 엄마")).toBeTruthy();
    expect(screen.getByText("여기 적힌 대로 기억해요.")).toBeTruthy();
    expect(screen.getByTestId("text-field-text")).toHaveStyle({ flexGrow: 1, borderRadius: 16, fontSize: 15, lineHeight: 24 });
  });

  test("grow 초점 아님: 테두리 1 line, 흰 바탕, 그림자 없음. 초점은 1.5 ink (그림자 없음)", async () => {
    await render(<TextField label="엄마" value="글" onChangeText={() => undefined} multiline grow />);
    const input = screen.getByTestId("text-field-text");
    expect(input).toHaveStyle({ borderWidth: 1, borderColor: color.line, backgroundColor: color.bg });
    expect(input).not.toHaveStyle({ shadowOpacity: 1 });
    await fireEvent(input, "focus");
    const focused = screen.getByTestId("text-field-text");
    expect(focused).toHaveStyle({ borderWidth: 1.5, borderColor: color.ink });
    expect(focused).not.toHaveStyle({ shadowOpacity: 1 });
  });

  test("한 줄 칸: 글 16, 초점은 테두리 1.5 ink + 흰 바탕, 그림자 없음 (DR-66)", async () => {
    await render(<TextField label="이름" value="가" onChangeText={() => undefined} />);
    const input = screen.getByTestId("text-field-text");
    expect(input).toHaveStyle({ fontSize: 16 });
    await fireEvent(input, "focus");
    const focused = screen.getByTestId("text-field-text");
    expect(focused).toHaveStyle({ borderWidth: 1.5, borderColor: color.ink, backgroundColor: color.bg });
    expect(focused).not.toHaveStyle({ shadowOpacity: 1 });
    expect(focused).not.toHaveStyle({ elevation: 2 });
  });
});
