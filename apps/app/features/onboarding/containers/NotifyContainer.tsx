import { BlockButton, IconPointList, TextButton, YongiAvatar } from "@yongi/ui";
import { useRef, useState } from "react";
import { StyleSheet, View } from "react-native";
import { common } from "../../../copy/common";
import { notify } from "../../../copy/Notify";
import { useServices } from "../../../lib/services";
import { useMe } from "../../me/hooks/use-me";
import { useBackAction } from "../hooks/use-back-action";
import { useGoNext } from "../hooks/use-go-next";
import { usePushToken } from "../hooks/use-push-token";
import { OnboardingFrame } from "../layout/OnboardingFrame";
import { ScreenTitle } from "../layout/ScreenText";

/**
 * Notify: 알림 허락 (notify.md). 허락이면 토큰을 등록하고, 거절이나 "나중에"는 같이 다음으로 간다.
 * 토큰 등록이 실패해도 넘어간다 (다음에 앱이 앞으로 올 때 다시 등록, `lib/push`).
 */
export function NotifyContainer() {
  const { push } = useServices();
  const me = useMe();
  const pushToken = usePushToken();
  const goNext = useGoNext();
  const [busy, setBusy] = useState(false);
  // 뒤로 버튼이 없다. 안드로이드 뒤로, iOS 쓸기는 "나중에" (navigation.md). later는 아래에서 정의된다
  const laterRef = useRef<() => Promise<void>>(async () => undefined);
  const { release } = useBackAction(() => void laterRef.current());

  const turnOn = async (): Promise<void> => {
    if (busy) return;
    setBusy(true);
    try {
      const permission = await push.requestPermission();
      if (permission.granted && permission.token) {
        await pushToken.mutateAsync({ token: permission.token, platform: permission.platform }).catch(() => undefined);
      }
      await goNext({ notificationsAsked: true, beforeLeave: release });
    } finally {
      setBusy(false);
    }
  };

  const later = async (): Promise<void> => {
    if (busy) return;
    await goNext({ notificationsAsked: true, beforeLeave: release });
  };

  laterRef.current = later;

  return (
    <OnboardingFrame
      centered
      gap={22}
      bottom={
        <>
          <BlockButton size="md" label={notify.cta} busy={busy} onPress={() => void turnOn()} />
          <TextButton tone="muted" label={common.later} disabled={busy} onPress={() => void later()} />
        </>
      }
    >
      <YongiAvatar species={me.data?.user.species ?? "flower"} size={88} backdrop="tint" />
      <ScreenTitle size="title3" center text={notify.title} />
      <View style={styles.list}>
        <IconPointList marker="dot" panel items={notify.points.map((text) => ({ text }))} />
      </View>
    </OnboardingFrame>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({ list: { alignSelf: "stretch" } });
