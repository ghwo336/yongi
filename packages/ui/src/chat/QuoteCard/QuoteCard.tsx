import { View } from "react-native";
import type { Species } from "@yongi/shared";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { PressableScale } from "../../press";
import { YongiAvatar } from "../../yongi/YongiAvatar";
import { ANSWERED_ICON, ANSWERED_STROKE, FACE, ICON, REPLY_HIT_SLOP, TEXT_MAX, styles } from "./QuoteCard.styles";

export type QuoteCardProps = {
  /** 머리 줄 글: "별용이가 물어봤어요 · 에어팟 프로 2세대" (글은 쓰는 쪽이 만든다) */
  head: string;
  /** 머리 줄 얼굴 (상대 용이의 종) */
  peerSpecies: Species;
  /** 상대 물음 원문 (그냥 글: 링크와 굵기 없음, 300자에서 자른다) */
  text: string;
  /** 답했으면 버튼 자리가 체크 줄이 된다: "답을 별용이에게 전했어요" */
  answered?: { label: string };
  /** "답하기" */
  replyLabel: string;
  /** 눌렀을 때: 입력칸 위 "답하는 중" 띠를 켜고 초점을 준다 (쓰는 쪽이 한다) */
  onReply: () => void;
};

/**
 * 상대 용이가 보낸 물음을 대화 안에 인용으로 보여 주는 카드 (DR-102, Y-39). 용이 말풍선이 아니라는 것을 모양(흰 카드, 테두리, 왼쪽 막대)으로 알린다.
 * 머리 줄과 본문은 한 덩어리로 읽고, "답하기"는 따로 버튼이다. 모델 기록에서는 빠진다 (이 부품이 아니라 서버가 한다).
 */
export function QuoteCard({ head, peerSpecies, text, answered, replyLabel, onReply }: QuoteCardProps) {
  const shown = Array.from(text).slice(0, TEXT_MAX).join("");
  return (
    <View testID="quote-card" style={styles.card}>
      <View accessible accessibilityLabel={`${head.replace(" · ", ", ")}. ${shown}`} style={styles.quote}>
        <View style={styles.head}>
          <YongiAvatar species={peerSpecies} size={FACE} />
          <Text style={styles.headText}>{head}</Text>
        </View>
        <View style={styles.body}>
          <View testID="quote-bar" style={styles.bar} />
          <Text style={styles.text}>{shown}</Text>
        </View>
      </View>
      {answered !== undefined ? (
        <View testID="quote-answered" accessible accessibilityLabel={answered.label} style={styles.answered}>
          <Icon name="check" size={ANSWERED_ICON} color="good" strokeWidth={ANSWERED_STROKE} />
          <Text style={styles.answeredText}>{answered.label}</Text>
        </View>
      ) : (
        <PressableScale accessibilityRole="button" accessibilityLabel={replyLabel} onPress={onReply} hitSlop={REPLY_HIT_SLOP} style={styles.reply}>
          <Icon name="reply" size={ICON} color="bg" />
          <Text style={styles.replyText}>{replyLabel}</Text>
        </PressableScale>
      )}
    </View>
  );
}
