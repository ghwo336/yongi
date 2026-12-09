import type { AskOption } from "@yongi/shared";
import { Icon, color, fontFamily, fontFamilyFor, fontSize, radius, size } from "@yongi/ui";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { cardStates } from "../../../copy/CardStates";
import { useOnline } from "../../net/use-online";
import { useSendMessage } from "../hooks/use-send-message";

/**
 * 심부름 전 선택지 질문 줄들 (AskCard 보드, DR-38): 바로 앞 용이 말풍선 아래에 이름, 부제, 오른쪽 꺾쇠 줄. 심부름 id가 없다.
 * 줄을 누르면 서버가 정한 글(`button.action.text`)을 내 말로 보낸다 (`send`): 확인 토큰도, 돈이 나가는 길도 없다.
 * 이미 답했으면(이 줄 뒤에 내 말이 있다) 줄 대신 CardStates "씀" 모양 한 줄 (DR-72): 체크 + 고른 답.
 * 내 말이 선택지 중 하나가 아니면 "답하지 않았어요" (muted, 체크 없음). 끊기면 보내지 못하니 줄은 눌리지 않는다.
 */
export function AskCardContainer({ options, answered, answerText }: { options: AskOption[]; answered: boolean; /** 이 질문 뒤 첫 내 말 (어느 선택지를 골랐는지 가리는 데 쓴다) */ answerText?: string }) {
  const send = useSendMessage();
  const online = useOnline();
  const inactive = !online;
  if (answered) {
    const chosen = options.find((option) => option.button.action.do === "send" && option.button.action.text === answerText);
    return (
      <View testID="ask-card" style={styles.column}>
        <View testID="ask-card-result" accessible accessibilityLabel={chosen?.title ?? cardStates.askNotAnswered} style={styles.result}>
          {chosen ? <Icon name="check" size={14} color="muted" strokeWidth={2} /> : null}
          <Text style={styles.resultLabel}>{chosen?.title ?? cardStates.askNotAnswered}</Text>
        </View>
      </View>
    );
  }
  return (
    <View testID="ask-card" style={styles.column}>
      {options.map((option) => (
        <Pressable
          key={option.id}
          accessibilityRole="button"
          accessibilityLabel={[option.title, option.sub].filter(Boolean).join(", ")}
          accessibilityState={{ disabled: inactive }}
          disabled={inactive}
          onPress={() => {
            if (option.button.action.do === "send") void send(option.button.action.text);
          }}
          style={({ pressed }) => [styles.row, pressed ? styles.pressed : null]}
        >
          <View style={styles.texts}>
            <Text style={styles.title}>{option.title}</Text>
            {option.sub !== undefined ? <Text style={styles.sub}>{option.sub}</Text> : null}
          </View>
          <Icon name="chevron" size={size.icon[2]} color="chevron" />
        </Pressable>
      ))}
    </View>
  );
}

// 시안 AskCard 보드: 줄 모서리 14, 테두리 1, 안쪽 13 / 16, 사이 12, 줄 사이 8, 폭 300. 이름 15 / 600, 부제 13 위 2.
// 눌림은 투명도 0.6 (DR-30). 답한 뒤는 CardStates "씀" 모양 (체크 14 + 글 13 muted, 사이 6, DR-72). 끊김 줄은 모양이 따로 없어 그대로 둔다 (디자인 질문)
const styles = StyleSheet.create({
  column: { alignSelf: "flex-start", width: "100%", maxWidth: 300, gap: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13, paddingHorizontal: 16, borderRadius: radius.field, borderWidth: 1, borderColor: color.line, backgroundColor: color.bg },
  texts: { flexGrow: 1, flexShrink: 1, gap: 2 },
  title: { fontFamily: fontFamilyFor("600"), fontSize: fontSize.body, color: color.ink },
  sub: { fontFamily, fontSize: fontSize.sub2, color: color.muted },
  pressed: { opacity: 0.6 },
  result: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 2 },
  resultLabel: { fontFamily, fontSize: fontSize.sub2, color: color.muted },
});
