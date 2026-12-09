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

/**
 * 글꼴을 따로 주지 않았거나 기본 가족이면, 굵기에 맞는 파일 이름을 고르고 fontWeight는 지운다.
 * 파일이 이미 그 굵기라 fontWeight를 같이 넘기면 Android가 재는 폭과 그리는 글꼴이 달라져
 * 두 줄 글의 뒷줄이 잘린다 (2026-12-07 실기기, PermsEmpty 제목).
 */
function withFont(style: StyleProp<TextStyle>): StyleProp<TextStyle> {
  const flat = StyleSheet.flatten(style) as TextStyle | undefined;
  const given = flat?.fontFamily;
  if (given !== undefined && !isOurFamily(given)) return style;
  const { fontWeight, ...rest } = flat ?? {};
  return { ...rest, fontFamily: given !== undefined && given !== fontFamily ? given : fontFamilyFor(fontWeight) };
}

function isOurFamily(name: string): boolean {
  return name === fontFamily || FONT_WEIGHTS.some((w) => name === fontFamilyFor(w));
}

/**
 * 한글은 어절 단위로 줄을 바꾼다 ("찾아볼까 / 용?"처럼 낱말 가운데서 끊기지 않게). iOS 전용 속성이고,
 * 부르는 쪽이 주면 그 값이 이긴다.
 * Android에는 같은 일을 하는 속성이 없다 (react-native 0.88 확인: textBreakStrategy는 줄 나누는 알고리즘만 고른다).
 */
const IOS_LINE_BREAK = "hangul-word" as const;

/** 부품은 react-native의 Text 대신 이것을 쓴다 */
export function Text(props: ComponentProps<typeof NativeText>) {
  return <NativeText lineBreakStrategyIOS={IOS_LINE_BREAK} {...props} style={withFont(props.style)} />;
}

export function TextInput(props: ComponentProps<typeof NativeTextInput>) {
  return <NativeTextInput lineBreakStrategyIOS={IOS_LINE_BREAK} {...props} style={withFont(props.style)} />;
}
