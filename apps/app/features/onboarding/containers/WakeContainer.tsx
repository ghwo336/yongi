import { BlockButton, IconPointList, TextButton, YongiAvatar } from "@yongi/ui";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { BackHandler, StyleSheet, View } from "react-native";
import { common } from "../../../copy/common";
import { wake } from "../../../copy/Wake";
import { waking } from "../../../copy/Waking";
import { fill } from "../../../lib/fill";
import { useServices } from "../../../lib/services";
import { useMe, useUpdateMe } from "../../me/hooks/use-me";
import { useWakeComplete, useWakePrepare } from "../hooks/use-wake";
import { OnboardingFrame } from "../layout/OnboardingFrame";
import { ScreenDesc, ScreenTitle } from "../layout/ScreenText";
import { StatusLine } from "../layout/StatusLine";

/** 단계가 여럿이어도 끝없이 돌지 않게 하는 상한 (register, transferLimit, enroll 셋 + 여유 하나) */
const MAX_ROUNDS = 4;

/**
 * Wake, Waking: 용이 깨우기 (wake.md, waking.md). prepare → 파우치 서명 창 → complete를 이어 하고, 응답의 agent로 단계 표시가 바뀐다.
 * `busy`가 참이면 Waking 모양이다 (버튼 자리에 상태 글, 단계마다 끝남, 지금, 아직).
 * 서명 취소, 실패, complete 실패는 Wake 모양으로 돌아온다. 자동으로 다시 하지 않는다 (CLAUDE.md 9): 사람이 다시 눌러야 한다.
 * `sign` 모달과 서명 스토어를 쓰지 않는다 (이 화면이 기다림을 보인다).
 */
export function WakeContainer() {
  const router = useRouter();
  const { pouchi } = useServices();
  const me = useMe();
  const updateMe = useUpdateMe();
  const prepare = useWakePrepare();
  const complete = useWakeComplete();
  const [busy, setBusy] = useState(false);

  const goHome = (): void => router.replace("/");

  const wakeNow = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      for (let round = 0; round < MAX_ROUNDS; round += 1) {
        const step = await prepare.mutateAsync(undefined);
        if (step.sign.mode !== "request") return; // 호출 묶음 서명은 길 NB (1b 이후)
        const outcome = await pouchi.openSignRequest({ requestId: step.sign.requestId, title: step.sign.title });
        if (outcome.status !== "approved") return;
        const { agent } = await complete.mutateAsync(outcome.resultHandle ? { resultHandle: outcome.resultHandle } : {});
        if (agent.awake) {
          goHome();
          return;
        }
      }
    } catch {
      // 서명 실패, complete 실패: Wake 모양으로 돌아온다 (끝난 단계는 agent.wakeSteps대로)
    } finally {
      setBusy(false);
    }
  };

  const defer = async (): Promise<void> => {
    if (busy) return;
    try {
      await updateMe.mutateAsync({ wakeDeferred: true });
      goHome();
    } catch {
      // 저장 실패: 화면 그대로
    }
  };

  useEffect(() => {
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!busy) void defer();
      return true; // 판정 중에는 막고, 아니면 "나중에"와 같다
    });
    return () => subscription.remove();
  });

  const user = me.data?.user;
  const forms = user?.yongiNameForms;
  if (!user || !forms) return null;

  const items = (me.data?.agent.wakeSteps ?? []).map((step) => (busy ? { text: step.label, state: step.state } : { text: step.label }));

  return (
    <OnboardingFrame
      centered
      gap={22}
      bottom={
        busy ? (
          <StatusLine text={waking.status} />
        ) : (
          <>
            <BlockButton size="md" label={wake.cta} onPress={() => void wakeNow()} />
            <TextButton tone="muted" label={common.later} onPress={() => void defer()} />
          </>
        )
      }
    >
      <YongiAvatar species={user.species ?? "flower"} size={88} backdrop="tint" />
      <View style={styles.heading}>
        <ScreenTitle size="title3" center text={fill(wake.titleTemplate, { name: forms.object })} />
        <ScreenDesc center text={fill(wake.descTemplate, { name: forms.subject })} />
      </View>
      <View style={styles.steps}>
        <IconPointList marker="dot" items={items} />
      </View>
    </OnboardingFrame>
  );
}

const styles = StyleSheet.create({
  heading: { gap: 8 },
  steps: { marginTop: 4, alignSelf: "center" },
});
