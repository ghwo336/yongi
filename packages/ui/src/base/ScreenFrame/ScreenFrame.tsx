import { useContext } from "react";
import type { ReactNode } from "react";
import { View } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { BOTTOM_PAD, styles } from "./ScreenFrame.styles";

export type ScreenFrameProps = {
  /** 위 머리 자리 (보통 TopBar). 없으면 비운다 */
  head?: ReactNode;
  /** 내용을 가운데 세운다 (Start, Login, Notify, Wake). 아니면 위에서부터 (Verify, Pick) */
  centered?: boolean;
  /** 내용 칸 사이 간격 (보드마다 다르다) */
  gap: number;
  /** 아래 버튼 줄 */
  bottom?: ReactNode;
  bottomGap?: number;
  /** 보드마다 다른 값 (VerifyForm 위 8, 옆 24. VerifyWait 옆 36. VerifyTaken 옆 32. 아래 줄 위 12) */
  topPad?: number;
  side?: number;
  bottomPadTop?: number;
  children: ReactNode;
};

/**
 * 가입과 본인 인증 화면의 바깥 틀: 위 머리 자리, 가운데 내용(flex 1), 아래 버튼 줄(옆 20, 아래 40).
 * 아래 줄 아래는 40 이상이고, 기기 아래 안전 영역(제스처 줄, 안드로이드 내비게이션 바)이 더 크면 그만큼 비운다.
 * 머리 자리의 위 안전 영역은 머리(TopBar)가 맡는다.
 */
export function ScreenFrame({ head, centered, gap, bottom, bottomGap = 4, topPad, side, bottomPadTop, children }: ScreenFrameProps) {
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
      {bottom ? (
        <View style={[styles.bottom, { gap: bottomGap, paddingBottom: bottomPad }, bottomPadTop === undefined ? null : { paddingTop: bottomPadTop }]}>{bottom}</View>
      ) : null}
    </View>
  );
}
