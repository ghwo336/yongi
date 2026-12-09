import { color } from "@yongi/ui";
import Svg, { Path, Rect } from "react-native-svg";

/**
 * 지갑 화면 전용 작은 그림 둘. 공용 Icon(packages/ui)에 copy, refresh가 생기면 그쪽으로 바꾼다 (보고서 "부품 변경").
 * 시안 TopUpEmpty(복사 두 네모), Wallet(새로고침) 그림 그대로: 24 격자, 선 1.8, 둥근 끝.
 */
export function CopyGlyph({ size = 20, tone = "muted" }: { size?: number; tone?: "muted" | "ink" | "bg" }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color[tone]} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Rect x={9} y={9} width={11} height={11} rx={2.5} />
      <Path d="M6 15H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v1" />
    </Svg>
  );
}

export function RefreshGlyph({ size = 22 }: { size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color.ink} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M21 12a9 9 0 1 1-2.64-6.36" />
      <Path d="M21 3.5v5h-5" />
    </Svg>
  );
}
