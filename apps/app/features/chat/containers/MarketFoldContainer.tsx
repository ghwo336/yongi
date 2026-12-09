import { CardFold, motion } from "@yongi/ui";
import { useRouter } from "expo-router";
import { useEffect } from "react";
import type { ReactNode } from "react";
import { AccessibilityInfo } from "react-native";
import Animated, { Easing, useReducedMotion, withDelay, withTiming } from "react-native-reanimated";
import type { EntryExitAnimationFunction, ExitAnimationsValues } from "react-native-reanimated";
import { market as copy } from "../../../copy/Market";
import { fill } from "../../../lib/fill";
import type { FoldLine } from "../store/market-fold";

/** 줄 글에서 가운뎃점은 쉼표로 읽는다: "에어팟 프로 2세대, 올렸어요, 95,000원" */
export function foldLabel(line: Pick<FoldLine, "title" | "status">): string {
  return fill(copy.foldLabelTemplate, { title: line.title, status: line.status.split(" · ").join(", ") });
}

/**
 * 대화에서 접힌 중고 카드 한 줄 (DR-98): 줄을 누르면 그 물건의 자리로 간다. 용이끼리 이야기가 있으면 이야기 화면, 아니면 이 심부름(내 중고 거래 상세).
 * `announce`가 참이면(화면이 뜬 뒤에 새로 접힌 줄) 상태 글을 한 번 읽어 준다 (polite, 기록을 여는 것은 읽지 않는다).
 */
export function MarketFoldContainer({ line, announce }: { line: FoldLine; announce: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (announce) {
      // 이미 읽는 말을 끊지 않고 이어서 읽는다 (queue). 없는 플랫폼은 그냥 읽기
      if (typeof AccessibilityInfo.announceForAccessibilityWithOptions === "function") AccessibilityInfo.announceForAccessibilityWithOptions(line.status, { queue: true });
      else AccessibilityInfo.announceForAccessibility(line.status);
    }
    // 한 번만 읽는다: 줄이 처음 나타난 순간
  }, []);
  return (
    <CardFold
      title={line.title}
      status={line.status}
      tone={line.tone}
      live={line.live}
      {...(line.photoUrl !== undefined ? { photo: { uri: line.photoUrl } } : {})}
      accessibilityLabel={foldLabel(line)}
      onPress={() => {
        if (line.threadId !== undefined) router.push({ pathname: "/peer/[threadId]", params: { threadId: line.threadId } });
        else router.push({ pathname: "/errands/[id]", params: { id: line.errandId } });
      }}
    />
  );
}

/** 크게 있던 카드가 줄로 접히며 빠질 때: 내용 투명도 `fadeMs`, 이어서 높이 `heightMs` ease-out. 까닭(눌림, 새 사건, 시간 지남)과 상관없이 늘 같다 (DR-98, DR-103) */
const bigExit: EntryExitAnimationFunction = (values: ExitAnimationsValues) => {
  "worklet";
  return {
    initialValues: { opacity: 1, height: values.currentHeight },
    animations: { opacity: withTiming(0, { duration: motion.fold.fadeMs }), height: withDelay(motion.fold.fadeMs, withTiming(0, { duration: motion.fold.heightMs, easing: Easing.out(Easing.ease) })) },
  };
};

/** 옛 줄이 빠질 때: `swapMs` (DR-103) */
const lineExit: EntryExitAnimationFunction = (values: ExitAnimationsValues) => {
  "worklet";
  return {
    initialValues: { opacity: 1, height: values.currentHeight },
    animations: { opacity: withTiming(0, { duration: motion.fold.swapMs }), height: withTiming(0, { duration: motion.fold.swapMs }) },
  };
};

/**
 * 중고 접기 대상 줄의 감싸개 (DR-98): 이 줄이 목록에서 빠질 때만 움직임이 있다 (크게 있던 카드는 `big`, 옛 줄은 `swapMs`). 동작 줄이기면 즉시.
 * 나타날 때는 다른 말처럼 그냥 나타난다.
 */
export function MarketFoldRow({ big, children }: { big: boolean; children: ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <Animated.View testID="market-fold-row" {...(reduced ? {} : { exiting: big ? bigExit : lineExit })}>
      {children}
    </Animated.View>
  );
}
