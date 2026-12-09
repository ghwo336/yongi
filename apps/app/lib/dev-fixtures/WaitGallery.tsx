import { Bubble, Composer, SendNote, WorkLine, color } from "@yongi/ui";
import { ScrollView, StyleSheet, View } from "react-native";
import { chatWait } from "../../copy/Chat";
import { home } from "../../copy/Home";

/**
 * 개발 전용 (고정 데이터 모드): 일하는 중 부품 모음 (ChatWaitStates 보드의 부품 칸: 하는 일 목록, 입력창 버튼, 답 중간, 멈췄어요와 받지 못했어요).
 * 시간 순서 칸은 글 설명이라 그리지 않는다. 같은 부품을 빈 동작으로 덮어 그려 겉모습만 찍는다 (이름 `wait:states`).
 */
const noop = (): void => undefined;
const KINDS = ["thinking", "notes", "web", "search", "calendar", "photo", "check"] as const;

export function WaitGallery({ name }: { name: string }) {
  if (name !== "wait:states") return null;
  const composer = (value: string, stop: boolean) => (
    <Composer value={value} onChange={noop} onSubmit={noop} placeholder="꽃용이에게 시키기" micLabel={home.micLabel} sendLabel={home.sendLabel} {...(stop ? { stop: { label: chatWait.stopLabel, onPress: noop } } : {})} />
  );
  return (
    <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
      <View style={styles.block}>
        {KINDS.map((kind) => (
          <WorkLine key={kind} icon={chatWait.activities[kind].icon} label={chatWait.activities[kind].label} />
        ))}
      </View>
      <View style={styles.block}>
        {composer("", false)}
        {composer("", true)}
        {composer("글을 쓰면", true)}
      </View>
      <View style={styles.block}>
        <Bubble from="yongi" text="토요일 오전 서울역 출발 SRT는 지금 세 편 남아 있어용." speakerLabel="꽃용이" />
        <WorkLine icon="search" label={chatWait.activities.check.label} dots />
      </View>
      <View style={styles.block}>
        <Bubble from="me" text="혼자, 서울역. SRT 남은 자리 있어?" speakerLabel={home.speakerMe} />
        <SendNote kind="stopped" label={chatWait.stoppedLabel} />
      </View>
      <View style={styles.block}>
        <Bubble from="me" text="혼자, 서울역. SRT 남은 자리 있어?" speakerLabel={home.speakerMe} />
        <SendNote kind="failed" label={chatWait.failedLabel} retryLabel={chatWait.retryLabel} onRetry={noop} />
      </View>
      <View style={styles.block}>
        <Bubble from="me" text="아주 긴 말" speakerLabel={home.speakerMe} />
        <SendNote kind="fix" label={chatWait.rejectReasonTemplates.too_long.replace("{max}", "2,000")} fixLabel={chatWait.fixLabel} onFix={noop} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, backgroundColor: color.bg },
  content: { paddingTop: 60, paddingHorizontal: 16, paddingBottom: 40, gap: 24 },
  block: { gap: 16 },
});
