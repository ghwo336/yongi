import type { ComponentProps } from "react";
import { Text as NativeText, TextInput as NativeTextInput } from "react-native";
import { font } from "./tokens";

/**
 * 글꼴 (tokens.json font.family). 굵기는 fontWeight로 준다.
 * 굵기별 글꼴 파일 이름은 tokens.json만으로는 알 수 없어 한 가족 이름만 쓴다 (Android에서 굵기마다 다른 이름이
 * 필요하면 글꼴을 싣는 앱(1a 12번)이 이름을 정하고 디자인 요청으로 tokens.json에 더한다).
 * 글꼴 파일을 싣는 일은 앱이 한다.
 */
export const fontFamily = font.family;

/** 부품은 react-native의 Text 대신 이것을 쓴다 */
export function Text(props: ComponentProps<typeof NativeText>) {
  return <NativeText {...props} style={[{ fontFamily }, props.style]} />;
}

export function TextInput(props: ComponentProps<typeof NativeTextInput>) {
  return <NativeTextInput {...props} style={[{ fontFamily }, props.style]} />;
}
