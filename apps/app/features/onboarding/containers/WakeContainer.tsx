import { BlockButton, IconPointList, TextButton, YongiAvatar } from "@yongi/ui";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { common } from "../../../copy/common";
import { wake } from "../../../copy/Wake";
import { waking } from "../../../copy/Waking";
import { fill } from "../../../lib/fill";
import { useServices } from "../../../lib/services";
import { useMe, useUpdateMe } from "../../me/hooks/use-me";
import { useOnline } from "../../net/use-online";
import { useBackAction } from "../hooks/use-back-action";
import { leaveOnboarding } from "../leave-onboarding";
import { useWakeComplete, useWakePrepare } from "../hooks/use-wake";
import { OnboardingFrame } from "../layout/OnboardingFrame";
import { ScreenDesc, ScreenTitle } from "../layout/ScreenText";
import { StatusLine } from "../layout/StatusLine";

/**
 * Wake, Waking: 용이 깨우기 (wake.md, waking.md). prepare → 파우치 서명 창 → complete를 이어 하고, 응답의 agent로 단계 표시가 바뀐다.
 * `busy`가 참이면 Waking 모양이다 (버튼 자리에 상태 글, 단계마다 끝남, 지금, 아직).
 * 한 번 누르면 prepare 한 번, 파우치 창 한 번, complete 한 번이다. 서버가 아직 단계가 남았다고 하면 Wake 모양으로 돌아와 다음 누름을 기다린다.
 * 서명 취소, 실패, complete 실패도 Wake 모양으로 돌아온다. 자동으로 다시 하지 않는다 (CLAUDE.md 9): 사람이 다시 눌러야 한다.
 * `sign` 모달과 서명 스토어를 쓰지 않는다 (이 화면이 기다림을 보인다).
 */
export function WakeContainer() {
  const router = useRouter();
  const { pouchi, haptics } = useServices();
  const me = useMe();
  const updateMe = useUpdateMe();
  const prepare = useWakePrepare();
  const complete = useWakeComplete();
  const online = useOnline();
  const [busy, setBusy] = useState(false);

  // 안드로이드 뒤로, iOS 쓸기는 "나중에". 판정 중(Waking)에는 막는다 (navigation.md). defer는 아래에서 정의된다
  const deferRef = useRef<() => Promise<void>>(async () => undefined);
  const busyRef = useRef(false);
  busyRef.current = busy;
  const { release } = useBackAction(() => {
    if (!busyRef.current) void deferRef.current();
  });

  const goHome = (): void => {
    release();
    leaveOnboarding(router);
  };

  const wakeNow = async (): Promise<void> => {
    if (busy || !online) return;
    haptics.impactLight(); // 돈, 서명이 시작되는 주 버튼 (feedback.md 진동 표)
    setBusy(true);
    try {
      const step = await prepare.mutateAsync(undefined);
      if (step.sign.mode !== "request") return; // 호출 묶음 서명은 길 NB (1b 이후)
      const outcome = await pouchi.openSignRequest({ requestId: step.sign.requestId, title: step.sign.title });
      if (outcome.status !== "approved") return;
      const { agent } = await complete.mutateAsync(outcome.resultHandle ? { resultHandle: outcome.resultHandle } : {});
      if (agent.awake) goHome();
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

  deferRef.current = defer;

  const user = me.data?.user;
  const forms = user?.yongiNameForms;
  if (!user || !forms) return null;

  // 보드(Wake, Waking): 첫 단계만 이름이 앞에 붙는다 ("꽃용이 신분증 만들기"). 서버 글에 이름이 이미 있으면 그대로 둔다.
  const stepText = (step: { id: string; label: string }): string => (step.id === "register" && user.yongiName !== undefined && !step.label.startsWith(user.yongiName) ? user.yongiName + " " + step.label : step.label);
  const items = (me.data?.agent.wakeSteps ?? []).map((step) => (busy ? { text: stepText(step), state: step.state } : { text: stepText(step) }));

  return (
    <OnboardingFrame
      centered
      gap={22}
      bottom={
        busy ? (
          <StatusLine text={waking.status} />
        ) : (
          <>
            <BlockButton size="md" label={wake.cta} disabled={!online} onPress={() => void wakeNow()} />
            <TextButton tone="muted" label={common.later} disabled={!online} onPress={() => void defer()} />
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

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({
  heading: { gap: 8 },
  steps: { marginTop: 4, alignSelf: "center" },
});
