// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 폴더는 없어진다.
import { StyleSheet, View } from "react-native";
import { useContext } from "react";
import type { ReactNode } from "react";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { color } from "@yongi/ui";

/**
 * 가입 화면의 바깥 틀 (시안 보드 Start, Login, Verify, Pick, Notify, Wake, Waking의 같은 구조):
 * 위 머리(선택), 가운데 내용(flex 1), 아래 버튼 줄(옆 20, 아래 40).
 * packages/ui에 화면 틀 부품이 없어 앱에 둔다 (디자인, ui 요청 대상: 보고에 적었다). 값은 보드 그대로.
 * `centered`는 내용을 가운데 세운다(Start, Login, Notify, Wake, Waking), 아니면 위에서부터(Verify, Pick).
 */
export type OnboardingFrameProps = {
  head?: ReactNode;
  centered?: boolean;
  /** 내용 칸 사이 간격 (보드마다 다르다) */
  gap: number;
  bottom?: ReactNode;
  bottomGap?: number;
  /** 보드마다 다른 값 (VerifyForm 위 8, 옆 24. VerifyWait 옆 36. VerifyTaken 옆 32. 아래 줄 위 12) */
  topPad?: number;
  side?: number;
  bottomPadTop?: number;
  children: ReactNode;
};

const SIDE_CENTERED = 28;
const SIDE_TOP = 24;
const BOTTOM_SIDE = 20;
const BOTTOM_PAD = 40;
const TOP_CONTENT_PAD = 20;

export function OnboardingFrame({ head, centered, gap, bottom, bottomGap = 4, topPad, side, bottomPadTop, children }: OnboardingFrameProps) {
  // 시안 Start 등: 아래 줄 아래 40. 기기 아래 안전 영역(제스처 줄, 안드로이드 내비게이션 바)이 40보다 크면 그만큼 비운다.
  const insets = useContext(SafeAreaInsetsContext);
  const bottomPad = Math.max(BOTTOM_PAD, insets?.bottom ?? 0);
  return (
    <View style={styles.root}>
      {head ?? null}
      <View
        style={[
          styles.content,
          centered ? styles.centered : styles.top,
          { gap },
          side === undefined ? null : { paddingHorizontal: side },
          topPad === undefined ? null : { paddingTop: topPad },
        ]}
      >
        {children}
      </View>
      {bottom ? <View style={[styles.bottom, { gap: bottomGap, paddingBottom: bottomPad }, bottomPadTop === undefined ? null : { paddingTop: bottomPadTop }]}>{bottom}</View> : null}
    </View>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: color.bg },
  content: { flex: 1 },
  centered: { justifyContent: "center", alignItems: "center", paddingHorizontal: SIDE_CENTERED },
  top: { paddingTop: TOP_CONTENT_PAD, paddingHorizontal: SIDE_TOP },
  bottom: { paddingHorizontal: BOTTOM_SIDE },
});
