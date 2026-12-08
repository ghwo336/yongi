import { Bubble, FaceRating, Icon, color, fontSize } from "@yongi/ui";
import type { StoredChatEvent } from "@yongi/shared";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { common } from "../../../copy/common";
import { useMe } from "../../me/hooks/use-me";
import { useOnline } from "../../net/use-online";
import { useCardAction } from "../hooks/use-card-action";
import { useChatState } from "../hooks/use-chat-state";
import { cardLife, emptyChatState } from "../store/chat-state";

/** OrderDone 보드: 평가 말풍선은 width 280, 안쪽 11 12 12 16 (오른쪽 12, 아래 12) */
const RATING_WIDTH = 280;
const RATING_INSET = { right: 12, bottom: 12 } as const;

type ResultEvent = Extract<StoredChatEvent, { type: "result" }>;
type RatingEvent = Extract<StoredChatEvent, { type: "rating" }>;

/**
 * 다녀옴 말풍선 (SSE `result`): 서버가 판정한 뒤에만 온다. 글은 서버 것 그대로, `receipt`가 참이면 말풍선 안에 영수증 링크
 * (누르면 `errands/[id]/receipt`). 앱이 성공을 먼저 그리지 않는다 (money-moments.md). 진동은 `useResultHaptics` 한 곳.
 */
export function ResultBubbleContainer({ result }: { result: ResultEvent }) {
  const router = useRouter();
  const me = useMe();
  const speaker = me.data?.user.yongiName;
  if (!speaker) return null;
  return (
    <Bubble from="yongi" text={result.text} speakerLabel={speaker}>
      {result.receipt ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={common.receiptLink}
          hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
          onPress={() => router.push({ pathname: "/errands/[id]/receipt", params: { id: result.errandId } })}
          style={styles.receipt}
        >
          <Icon name="shield" size={13} color="muted" strokeWidth={2} />
          <Text style={styles.receiptLabel}>{common.receiptLink}</Text>
        </Pressable>
      ) : null}
    </Bubble>
  );
}

/**
 * 평가 말풍선 (SSE `rating`, order-done.md): "어땠어용?" 아래 얼굴 칸 셋. 누르면 그 칸의 `CardAction`(`rate`)을 `useCardAction`이 실행하고
 * 그 칸만 busy, 다른 칸은 비활성. 평가는 말 버튼이라 진동이 없다. 누른 뒤(씀)는 칸 줄 자리에 체크 14와 누른 칸 글 13 muted (card-states.md,
 * order-done.md "평가 누른 뒤"). FaceRating에 씀 모양 prop이 없어 부품 조합으로 그린다 (DR-40, 부품에 생기면 바꾼다).
 */
export function RatingContainer({ itemKey, rating }: { itemKey: string; rating: RatingEvent }) {
  const me = useMe();
  const online = useOnline();
  const state = useChatState() ?? emptyChatState;
  const run = useCardAction(rating.errandId);
  const life = cardLife(state, itemKey);
  const user = me.data?.user;
  if (!user?.yongiName || !user.species) return null;

  const faces = rating.options.flatMap((option) => (option.action.do === "rate" ? [{ face: option.action.face, label: option.label }] : []));
  const busyFace = life.busyButton?.startsWith("face:") ? (Number(life.busyButton.slice(5)) as 1 | 2 | 3) : undefined;
  return (
    <Bubble from="yongi" text={rating.say} speakerLabel={user.yongiName} width={RATING_WIDTH} inset={RATING_INSET}>
      {life.life === "used" ? (
        life.pressedLabel !== undefined ? (
          <View testID="rating-used" accessible accessibilityLabel={life.pressedLabel} style={styles.used}>
            <Icon name="check" size={14} color="muted" strokeWidth={2} />
            <Text style={styles.usedLabel}>{life.pressedLabel}</Text>
          </View>
        ) : null
      ) : (
        <FaceRating
          species={user.species}
          items={faces}
          {...(busyFace !== undefined ? { busyFace } : {})}
          disabled={!online || life.otherBusy || life.busyButton !== undefined}
          onPick={(face) => {
            const option = rating.options.find((candidate) => candidate.action.do === "rate" && candidate.action.face === face);
            if (option) void run(option.action, { cardKey: itemKey, button: "face:" + String(face), label: option.label });
          }}
        />
      )}
    </Bubble>
  );
}

// DR-34, DR-40: 임시. 씀 줄은 CardStates 보드의 결과 줄(체크 14, 글 13 muted, 간격 6)과 같다.
// OrderDone 보드: 영수증 줄은 왼쪽 맞춤, 아이콘 13과 글 13 muted, 사이 5, 높이 24 (터치는 hitSlop으로 44). 말풍선 안 사이는 6이라 부품의 10에서 4를 당긴다
const styles = StyleSheet.create({
  receipt: { flexDirection: "row", alignItems: "center", gap: 5, minHeight: 24, marginTop: -4 },
  receiptLabel: { fontSize: fontSize.sub2, color: color.muted },
  used: { flexDirection: "row", alignItems: "center", gap: 6 },
  usedLabel: { fontSize: fontSize.sub2, color: color.muted },
});
