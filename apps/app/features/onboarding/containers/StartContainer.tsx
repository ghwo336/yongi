import { BlockButton, FactNote, OnboardingHero } from "@yongi/ui";
import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { start } from "../../../copy/Start";
import { OnboardingFrame } from "../layout/OnboardingFrame";

/** Start: 시작. 정적 화면, 서버를 부르지 않는다 (docs/wiki/design/screens/onboarding/start.md). */
export function StartContainer() {
  const router = useRouter();
  return (
    <OnboardingFrame
      centered
      gap={28}
      bottomGap={6}
      bottom={
        <>
          <BlockButton size="md" label={start.cta} onPress={() => router.push("/login")} />
          <View style={styles.note}>
            <FactNote size={12} tone="muted" text={start.note} />
          </View>
        </>
      }
    >
      <OnboardingHero title={[...start.title] as [string, string]} desc={[...start.desc] as [string, string]} />
    </OnboardingFrame>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({ note: { marginTop: 6, alignItems: "center" } });
