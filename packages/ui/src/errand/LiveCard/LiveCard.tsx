import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Pressable, View } from "react-native";
import { PressableRow } from "../../press";
import type { IconName } from "@yongi/shared";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { KindTag } from "../../base/KindTag";
import { PulseDots } from "../../base/PulseDots";
import { useYongiTheme } from "../../base/theme";
import { formatElapsed } from "./LiveCard.elapsed";
import { LiveCardTag } from "./LiveCard.tag";
import { opacity } from "../../tokens";
import { ACTION_ICON, BOX, BOX_RADIUS, DONE_ICON, DONE_ICON_STROKE, HEAD_RADIUS, ICON_IN_BOX, STATUS_GAP, TIME_GAP, styles } from "./LiveCard.styles";

export type LiveCardProps = {
  state: "paying" | "calling" | "waiting" | "paused" | "done" | "handoff" | "searching" | "stopped";
  icon: IconName;
  title: string;
  sub?: string;
  startedAtMs?: number;
  doneLabel?: string;
  statusLabel?: string;
  /** 끊겨서 멈춘 카드의 오른쪽 꼬리표 ("멈춤", DR-50/51). 있으면 점과 시간 대신 이것만 보인다. */
  tag?: string;
  compact?: boolean;
  inlineNote?: ReactNode;
  children?: ReactNode;
  onPress?: () => void;
  /** 안쪽 판 아래 가운데 글자 버튼 (웹 찾기의 "멈추기", DR-78). 아이콘 16 + 14/600 회색, 높이 40. */
  action?: LiveCardAction;
  /** 맨 아래 글자 버튼 + 오른쪽 꺾쇠 (용이끼리 짧은 카드의 "이야기 보기", DR-88). 14/600, 높이 40, 꺾쇠 16 muted. 끝난 카드에도 남는다. */
  footerAction?: LiveCardFooterAction;
  /**
   * 끝난 용이끼리 이야기의 접힌 모양 (DR-95): 머리 상자 아이콘 muted, 오른쪽 "끝남" 12 muted (doneLabel, 체크 없음), 머리 아래 한 줄 이유 13 muted,
   * 점과 마지막 말은 없다. `good`이면 이유 앞에 체크 (가격이 맞아 거래 카드로 넘어간 경우). "이야기 보기"(footerAction)는 남는다 (높이 36).
   */
  ended?: { text: string; good?: boolean };
  /** 제목 앞 종류 꼬리표 (DR-110, 내역의 작은 카드). 회색 판 위라 흰 바탕. 서버 글 (`kindLabel`) */
  kindTag?: string;
};

export type LiveCardFooterAction = { label: string; onPress: () => void };

export type LiveCardAction = { icon: IconName; label: string; onPress: () => void; busy?: boolean };

/** 시간은 시작 시각에서 1초마다 센다. 센 시간은 읽지 않는다 (카드 라벨에 없다). */
function useElapsed(startedAtMs: number | undefined, running: boolean): string | undefined {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running || startedAtMs === undefined) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [running, startedAtMs]);
  return running && startedAtMs !== undefined ? formatElapsed(now - startedAtMs) : undefined;
}

/**
 * 진행 카드: 아이콘 상자, 제목, 부제, 오른쪽 시간과 꽃색 점, 안쪽 줄들.
 * 머리 줄이 한 덩어리로 읽히고(누르면 버튼), 안쪽 줄들(children)은 따로 읽힌다.
 * 머리 줄만 눌리면 머리 줄에 덮개 6% (안쪽 모서리 14), 카드는 줄지 않는다 (DR-92).
 * 안쪽 흰 판은 그리지 않는다 (컨테이너가 Panel로 감싸 children에 준다). 작게(내역)는 안쪽에 한 줄 메모.
 */
export function LiveCard({
  state,
  icon,
  title,
  sub,
  startedAtMs,
  doneLabel,
  statusLabel,
  tag,
  compact,
  inlineNote,
  children,
  onPress,
  action,
  footerAction,
  ended,
  kindTag,
}: LiveCardProps) {
  const theme = useYongiTheme();
  const key = compact ? "compact" : "normal";
  const counting = state === "paying" || state === "calling" || state === "waiting" || state === "searching";
  const elapsed = useElapsed(startedAtMs, counting && !statusLabel && !tag);
  const accentText = { color: theme.accent };
  const still = Boolean(compact);

  let right: ReactNode = null;
  if (tag) {
    right = <LiveCardTag label={tag} />;
  } else if (ended !== undefined) {
    right = doneLabel ? <Text testID="live-card-ended-label" style={styles.endedLabel}>{doneLabel}</Text> : null;
  } else if (state === "done") {
    right = doneLabel ? (
      <View style={[styles.right, { gap: 4 }]}>
        <Icon name="check" size={DONE_ICON} color="muted" strokeWidth={DONE_ICON_STROKE} />
        <Text style={styles.doneLabel}>{doneLabel}</Text>
      </View>
    ) : null;
  } else if (state === "handoff") {
    right = <PulseDots size={8} count={3} tone="accent" />;
  } else if (statusLabel) {
    right = (
      <View style={[styles.right, { gap: STATUS_GAP }]}>
        <PulseDots size={6} count={1} tone="accent" animate={!still} />
        <Text style={[styles.time, accentText]}>{statusLabel}</Text>
      </View>
    );
  } else if (counting) {
    right = (
      <View style={[styles.right, { gap: TIME_GAP[key] }]}>
        <PulseDots size={6} count={1} tone="accent" animate={!still} />
        {elapsed ? (
          <Text testID="live-card-time" style={[styles.time, accentText]}>
            {elapsed}
          </Text>
        ) : null}
      </View>
    );
  }

  const headContent = (
    <>
      <View
        testID="live-card-box"
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        style={[styles.box, { width: BOX[key], height: BOX[key], borderRadius: BOX_RADIUS[key] }]}
      >
        <Icon name={icon} size={ICON_IN_BOX} color={ended !== undefined ? "muted" : "ink"} />
      </View>
      <View style={styles.texts}>
        {kindTag ? (
          <View style={styles.titleRow}>
            <KindTag label={kindTag} onSurface />
            <Text numberOfLines={1} style={[styles.title, styles.titleShrink]}>
              {title}
            </Text>
          </View>
        ) : (
          <Text style={styles.title}>{title}</Text>
        )}
        {sub ? <Text style={styles.sub}>{sub}</Text> : null}
      </View>
      {right}
    </>
  );
  // 시간은 읽지 않는다. 끝(걸린 시간)과 진행 중 글은 읽는다.
  const label = [kindTag, title, sub, state === "done" ? doneLabel : (tag ?? statusLabel), ended?.text].filter(Boolean).join(", ");
  const shell = [styles.shell, ended !== undefined ? styles.shellEnded : state === "done" ? styles.shellDone : null];
  return (
    <View testID="live-card" style={shell}>
      {onPress ? (
        <PressableRow testID="live-card-head" accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.head, { borderRadius: HEAD_RADIUS }]}>
          {headContent}
        </PressableRow>
      ) : (
        <View testID="live-card-head" accessible accessibilityLabel={label} style={styles.head}>
          {headContent}
        </View>
      )}
      {ended !== undefined ? (
        <View testID="live-card-ended-note" style={styles.endedNote}>
          {ended.good ? <Icon name="check" size={13} color="good" strokeWidth={2.2} /> : null}
          <Text style={styles.endedNoteText}>{ended.text}</Text>
        </View>
      ) : null}
      {compact && inlineNote ? <View style={styles.inlineNote}>{inlineNote}</View> : null}
      {children}
      {action ? (
        <Pressable
          testID="live-card-action"
          accessibilityRole="button"
          accessibilityLabel={action.label}
          accessibilityState={{ disabled: Boolean(action.busy), busy: Boolean(action.busy) }}
          disabled={action.busy}
          onPress={action.onPress}
          style={({ pressed }) => [styles.action, pressed ? { opacity: opacity.pressed } : null]}
        >
          <Icon name={action.icon} size={ACTION_ICON} color="muted" />
          <Text style={styles.actionLabel}>{action.label}</Text>
        </Pressable>
      ) : null}
      {footerAction ? (
        <Pressable
          testID="live-card-footer-action"
          accessibilityRole="button"
          accessibilityLabel={footerAction.label}
          onPress={footerAction.onPress}
          style={({ pressed }) => [styles.footerAction, ended !== undefined ? styles.footerActionEnded : null, pressed ? { opacity: opacity.pressed } : null]}
        >
          <Text style={styles.footerActionLabel}>{footerAction.label}</Text>
          <Icon name="chevron" size={ACTION_ICON} color="muted" />
        </Pressable>
      ) : null}
    </View>
  );
}
