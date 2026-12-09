import { useEffect, useRef, useState } from "react";
import { Image, View } from "react-native";
import type { ImageSourcePropType } from "react-native";
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from "react-native-reanimated";
import { Text } from "../../Text";
import { PressableRow } from "../../press";
import { Icon } from "../../base/Icon";
import { PulseDots } from "../../base/PulseDots";
import { motion, size } from "../../tokens";
import { CHEVRON, styles } from "./CardFold.styles";

export type CardFoldProps = {
  /** "에어팟 프로 2세대" */
  title: string;
  /** "올렸어요 · 95,000원" (서버 글 그대로) */
  status: string;
  /** 팔았어요, 샀어요만 good */
  tone?: "muted" | "good";
  /** 진행 중이면 상태 앞 점 6 */
  live?: boolean;
  /** 없으면 tag 아이콘 상자 */
  photo?: ImageSourcePropType;
  /** "에어팟 프로 2세대, 올렸어요, 95,000원" (쓰는 쪽이 만든다) */
  accessibilityLabel: string;
  /** 내 중고 거래 상세 또는 용이끼리 이야기 */
  onPress: () => void;
  /** 누름 덮개를 켠 채로 보인다 (하네스 전용, 누르는 동안 모양) */
  pressed?: boolean;
};

/**
 * 대화 안에서 접힌 중고 카드 한 줄 (DR-98): 끝났거나 기다리는 중고 일을 사진, 제목, 상태 한 줄로 보여 주고, 줄 전체를 누르면 그 물건의 자리로 간다.
 * 누름은 목록 줄 덮개 6% (DR-91). 줄 하나가 버튼이라 읽기는 "제목, 상태, 버튼"이고 사진과 점은 장식이다.
 * 상태 글이 바뀌면 `motion.fold.swapMs` 크로스페이드 (동작 줄이기면 바로). 한 물건에 한 줄, 언제 접히나, 접히는 움직임은 쓰는 쪽(컨테이너)이 정한다.
 */
export function CardFold({ title, status, tone = "muted", live, photo, accessibilityLabel, onPress, pressed }: CardFoldProps) {
  const reduced = useReducedMotion();
  // 사진 주소가 만료되었거나 못 읽으면 tag 아이콘 상자로 (서명 주소는 짧게 산다, DR-103). 새 주소가 오면 다시 시도
  const [failedPhoto, setFailedPhoto] = useState<ImageSourcePropType | undefined>(undefined);
  const photoFailed = photo !== undefined && failedPhoto === photo;
  const opacity = useSharedValue(1);
  const shown = useRef(status);
  useEffect(() => {
    if (shown.current === status) return;
    shown.current = status;
    if (reduced) return;
    opacity.value = 0;
    opacity.value = withTiming(1, { duration: motion.fold.swapMs });
  }, [status, reduced, opacity]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return (
    <PressableRow testID="card-fold" accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onPress} style={styles.row} {...(pressed === true ? { held: true } : {})}>
      <View testID="card-fold-photo-box" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.photo}>
        {photo !== undefined && !photoFailed ? <Image testID="card-fold-photo" source={photo} style={styles.image} onError={() => setFailedPhoto(photo)} /> : <Icon name="tag" size={size.icon[5]} color="chevron" />}
      </View>
      <View style={styles.texts}>
        <Text numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        <Animated.View testID="card-fold-status" style={[styles.statusRow, fade]}>
          {live === true ? (
            <View testID="card-fold-dot" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <PulseDots size={6} count={1} tone="muted" />
            </View>
          ) : null}
          <Text numberOfLines={1} style={[styles.status, tone === "good" ? styles.statusGood : null]}>
            {status}
          </Text>
        </Animated.View>
      </View>
      <View accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.chevron}>
        <Icon name="chevron" size={CHEVRON} color="chevron" />
      </View>
    </PressableRow>
  );
}
