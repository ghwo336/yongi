import type { ComponentProps } from "react";
import { Text as NativeText, TextInput as NativeTextInput, StyleSheet } from "react-native";
import type { StyleProp, TextStyle } from "react-native";
import { font } from "./tokens";

/**
 * 글꼴 (tokens.json font.family). 굵기는 fontWeight로 준다.
 * 굵기마다 글꼴 파일이 따로라서 굵기별 이름으로 싣는다 (400은 가족 이름 그대로, 나머지는 "가족 이름 굵기").
 * 한 이름만 실으면 Android와 iOS 모두 600, 700이 400 파일로 그려진다 (2026-12-07 실기기에서 확인).
 * 글꼴 파일을 싣는 일은 앱이 한다 (`FONT_WEIGHTS`마다 `fontFamilyFor(굵기)` 이름으로).
 */
export const fontFamily = font.family;

/** 앱이 싣는 굵기 (tokens.json font.weights) */
export const FONT_WEIGHTS = ["400", "500", "600", "700"] as const;
export type FontWeight = (typeof FONT_WEIGHTS)[number];

/** 굵기에 맞는 글꼴 이름. 모르는 굵기는 가장 가까운 실린 굵기로. */
export function fontFamilyFor(weight: TextStyle["fontWeight"]): string {
  const n = weight === "bold" ? 700 : weight === "normal" || weight === undefined ? 400 : Number(weight);
  if (!Number.isFinite(n) || n <= 450) return fontFamily;
  if (n < 550) return `${fontFamily} 500`;
  if (n < 650) return `${fontFamily} 600`;
  return `${fontFamily} 700`;
}

/** 글꼴을 따로 주지 않았거나 기본 가족이면, 굵기에 맞는 파일 이름을 고른다 */
function withFont(style: StyleProp<TextStyle>): StyleProp<TextStyle> {
  const flat = StyleSheet.flatten(style) as TextStyle | undefined;
  const given = flat?.fontFamily;
  if (given !== undefined && given !== fontFamily) return style;
  return [style, { fontFamily: fontFamilyFor(flat?.fontWeight) }];
}

/** 부품은 react-native의 Text 대신 이것을 쓴다 */
export function Text(props: ComponentProps<typeof NativeText>) {
  return <NativeText {...props} style={withFont(props.style)} />;
}

export function TextInput(props: ComponentProps<typeof NativeTextInput>) {
  return <NativeTextInput {...props} style={withFont(props.style)} />;
}
