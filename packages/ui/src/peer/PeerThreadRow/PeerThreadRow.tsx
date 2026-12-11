import { Image, Pressable, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import type { Species } from "@yongi/shared";
import { Text } from "../../Text";
import { motion } from "../../tokens";
import { Icon } from "../../base/Icon";
import { PulseDots } from "../../base/PulseDots";
import { makeTheme } from "../../base/theme";
import { YongiAvatar } from "../../yongi/YongiAvatar";
import { MINE, SEARCH_ICON, STATUS_DOT, THEIRS_ART, styles } from "./PeerThreadRow.styles";

/**
 * 꼬리표 하나 (DR-93, 2026-12-09c 2절 표). 모양은 넷: talking은 회색 점 + 회색 600 글, needs_you는 내 꽃색 글 + 연한 바탕 (꽃색은 이것만),
 * sold와 bought는 good 체크 + good 600 글, trading, checking, mismatch, closed, refunded("환불됐어요", DR-97)는 회색 600 글. 글은 쓰는 쪽이 준다.
 * haggling("흥정 중", DR-109)은 talking과 같은 모양 (회색 점 + 회색 600 글).
 */
export type PeerRowStatus = "talking" | "haggling" | "needs_you" | "trading" | "checking" | "sold" | "bought" | "mismatch" | "closed" | "refunded";

/**
 * 상대 찾는 중 줄 (DR-111, PeerListWaiting 보드): 이야기가 아직 없는 내 매물, 구하기. 매물 사진 44 모서리 12 (구하기는 search 아이콘 회색 상자) + 내 용이 얼굴 20,
 * 제목 물건 이름 15/600, 오른쪽 위 "N일째", 둘째 줄 "중고 팔기 · {가격}", 꼬리표 회색 점 + "상대 찾는 중". 마지막 말 줄과 종류 알약은 없다.
 */
export type PeerWaitingRowProps = {
  mine: { species: Species };
  /** 매물 사진 (구하기는 없다) */
  photoUrl?: string;
  title: string;
  /** "중고 팔기 · 40,000원" */
  sub: string;
  /** "2일째" */
  timeLabel: string;
  /** "상대 찾는 중" */
  statusLabel: string;
  onPress: () => void;
  last?: boolean;
  pressed?: boolean;
};

export type PeerThreadRowProps = {
  theirs: { name: string; species: Species };
  mine: { species: Species };
  /** "중고 · 파는 중" */
  kindLabel: string;
  /** 서버가 만날 곳까지 붙여 준다: "에어팟 프로 2세대 · 합정역" (DR-91 5절) */
  title: string;
  /** "별용이: 목요일 저녁 7시, ..." */
  lastMessage: string;
  /** "방금", "3분 전", "12월 5일" */
  timeLabel: string;
  status: PeerRowStatus;
  /** 꼬리표 글: "이야기 중", "내 확인 필요", "거래 중", "확인 중", "팔았어요", "샀어요", "안 맞았어요", "이야기가 끝났어요", "환불됐어요" (DR-93 표, DR-97) */
  statusLabel: string;
  onPress: () => void;
  /** 아래 선 없음 */
  last?: boolean;
  /** 누름 덮개를 켠 채로 보인다 (하네스 전용, 누르는 동안 모양) */
  pressed?: boolean;
};


function usePressOverlay(pressed: boolean | undefined) {
  const overlay = useSharedValue(pressed ? 1 : 0);
  const overlayStyle = useAnimatedStyle(() => ({ opacity: overlay.value }));
  return {
    overlayStyle,
    onPressIn: () => {
      overlay.value = 1;
    },
    onPressOut: () => {
      overlay.value = withTiming(0, { duration: motion.press.outMs });
    },
  };
}

/** 상대 찾는 중 줄 (PeerThreadRow의 waiting 꼴, DR-111). 누름 덮개는 이야기 줄과 같다. */
export function PeerWaitingRow({ mine, photoUrl, title, sub, timeLabel, statusLabel, onPress, last, pressed }: PeerWaitingRowProps) {
  const press = usePressOverlay(pressed);
  return (
    <Pressable
      testID="peer-waiting-row"
      accessibilityRole="button"
      accessibilityLabel={[title, sub, timeLabel, statusLabel].join(", ")}
      onPress={onPress}
      onPressIn={press.onPressIn}
      onPressOut={press.onPressOut}
      style={[styles.row, last ? styles.rowLast : null]}
    >
      <Animated.View pointerEvents="none" style={[styles.overlay, press.overlayStyle]} />
      <View testID="peer-waiting-row-face" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.face}>
        {photoUrl ? (
          <View testID="peer-waiting-row-photo" style={styles.photo}>
            <Image source={{ uri: photoUrl }} resizeMode="cover" style={styles.photoImage} />
          </View>
        ) : (
          <View testID="peer-waiting-row-search" style={[styles.photo, styles.searchBox]}>
            <Icon name="search" size={SEARCH_ICON} color="ink" />
          </View>
        )}
        <View style={styles.mineWrap}>
          <YongiAvatar species={mine.species} size={MINE} backdrop="ring" />
        </View>
      </View>
      <View style={styles.body}>
        <View style={styles.head}>
          <Text numberOfLines={1} style={[styles.name, styles.waitingTitle]}>
            {title}
          </Text>
          <Text style={styles.time}>{timeLabel}</Text>
        </View>
        <Text numberOfLines={1} style={styles.title}>
          {sub}
        </Text>
        <View style={styles.status}>
          <View style={styles.statusRow}>
            <PulseDots size={STATUS_DOT} count={1} tone="muted" />
            <Text style={styles.statusTalking}>{statusLabel}</Text>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

/** 용이끼리 목록의 이야기 한 줄. 누르는 동안 줄 전체에 ink 6% 덮개 (바로 켜고 150ms로 끈다). 끝난 줄도 흐리게 하지 않는다. */
export function PeerThreadRow({ theirs, mine, kindLabel, title, lastMessage, timeLabel, status, statusLabel, onPress, last, pressed }: PeerThreadRowProps) {
  const overlay = useSharedValue(pressed ? 1 : 0);
  const overlayStyle = useAnimatedStyle(() => ({ opacity: overlay.value }));
  const mineTheme = makeTheme(mine.species);
  const label = [theirs.name, kindLabel, title, lastMessage, statusLabel].join(", ");
  return (
    <Pressable
      testID="peer-thread-row"
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      onPressIn={() => {
        overlay.value = 1;
      }}
      onPressOut={() => {
        overlay.value = withTiming(0, { duration: motion.press.outMs });
      }}
      style={[styles.row, last ? styles.rowLast : null]}
    >
      <Animated.View testID="peer-thread-row-overlay" pointerEvents="none" style={[styles.overlay, overlayStyle]} />
      <View testID="peer-thread-row-face" accessible={false} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden style={styles.face}>
        <View style={[styles.theirs, { backgroundColor: makeTheme(theirs.species).accentTint }]}>
          <YongiAvatar species={theirs.species} size={THEIRS_ART} />
        </View>
        <View style={styles.mineWrap}>
          <YongiAvatar species={mine.species} size={MINE} backdrop="ring" />
        </View>
      </View>
      <View style={styles.body}>
        <View style={styles.head}>
          <Text numberOfLines={1} style={styles.name}>
            {theirs.name}
          </Text>
          <View style={styles.kind}>
            <Text numberOfLines={1} style={styles.kindText}>
              {kindLabel}
            </Text>
          </View>
          <Text style={styles.time}>{timeLabel}</Text>
        </View>
        <Text numberOfLines={1} style={styles.title}>
          {title}
        </Text>
        <Text testID="peer-thread-row-last" numberOfLines={1} style={styles.last}>
          {lastMessage}
        </Text>
        <View style={styles.status}>
          {status === "talking" || status === "haggling" ? (
            <View style={styles.statusRow}>
              <PulseDots size={STATUS_DOT} count={1} tone="muted" />
              <Text style={styles.statusTalking}>{statusLabel}</Text>
            </View>
          ) : status === "needs_you" ? (
            <View testID="peer-thread-row-needs" style={[styles.statusNeeds, { backgroundColor: mineTheme.accentTint }]}>
              <Text style={[styles.statusNeedsText, { color: mineTheme.accent }]}>{statusLabel}</Text>
            </View>
          ) : status === "sold" || status === "bought" ? (
            <View style={styles.statusRow}>
              <Icon name="check" size={13} color="good" />
              <Text style={styles.statusDeal}>{statusLabel}</Text>
            </View>
          ) : (
            <Text testID="peer-thread-row-muted" style={styles.statusOff}>
              {statusLabel}
            </Text>
          )}
        </View>
      </View>
    </Pressable>
  );
}
