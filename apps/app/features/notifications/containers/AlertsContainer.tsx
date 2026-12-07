import { FactNote, ListGroup, PillButton, SwitchRow, TopBar, color, fontFamily, fontSize } from "@yongi/ui";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { AppState, ScrollView, StyleSheet, Text, View } from "react-native";
import { alerts as copy, alertsOff } from "../../../copy/Alerts";
import { fill } from "../../../lib/fill";
import { useServices } from "../../../lib/services";
import { ReadState } from "../../layout/ReadState";
import { useMe } from "../../me/hooks/use-me";
import { useOnline } from "../../net/use-online";
import { usePushToken } from "../../onboarding/hooks/use-push-token";
import { useNotifySettings, useUpdateNotifySettings } from "../hooks/use-notify-settings";
import type { NotifyKey } from "../hooks/use-notify-settings";

const KEYS: readonly NotifyKey[] = ["storeAccepted", "done", "failed", "subscriptionReminder"];

/**
 * 알림 설정 (alerts.md, alerts-off.md): 네 스위치는 돈과 무관한 설정이라 낙관적으로 바로 바뀌고 실패하면 되돌린다 (진동 selection).
 * 기기 알림 권한이 꺼져 있으면 AlertsOff 모양(안내와 "설정 열기", 스위치 비활성). 설정에서 켜고 돌아오면 모양이 바뀌고 푸시 토큰을 등록한다.
 * 끊김이면 스위치 비활성 (PATCH를 보내지 않는다). 한도 질문 알림은 끄는 칸이 없다 (줄을 더하지 않는다).
 */
export function AlertsContainer() {
  const router = useRouter();
  const online = useOnline();
  const { push, haptics } = useServices();
  const me = useMe();
  const query = useNotifySettings();
  const update = useUpdateNotifySettings();
  const pushToken = usePushToken();
  const [granted, setGranted] = useState<boolean | undefined>(undefined);
  const wasGranted = useRef<boolean | undefined>(undefined);
  const settings = query.data;
  const subject = me.data?.user.yongiNameForms?.subject;

  // 들어올 때와 앱이 앞으로 올 때마다 권한을 읽는다. 켜진 것을 알면 토큰을 등록한다
  useEffect(() => {
    let alive = true;
    // 권한이 꺼져 있다가 처음 켜진 것을 알았을 때만 토큰을 등록한다 (처음 들어올 때부터 켜져 있으면 이미 등록되어 있다)
    const check = async (): Promise<void> => {
      const now = await push.isGranted();
      if (!alive) return;
      const before = wasGranted.current;
      wasGranted.current = now;
      setGranted(now);
      if (now && before === false) {
        const result = await push.requestPermission(); // 이미 허락이면 창 없이 토큰만 준다
        if (alive && result.token !== undefined) pushToken.mutate({ token: result.token, platform: result.platform });
      }
    };
    void check();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void check();
    });
    return () => {
      alive = false;
      subscription.remove();
    };
    // 권한 읽기는 한 번 묶는다 (토큰 등록은 앱이 앞으로 올 때)
  }, [push]);

  const openSettings = async (): Promise<void> => {
    // 아직 한 번도 묻지 않았으면(iOS) OS 권한 창을 먼저 띄운다
    if (!(await push.hasAsked())) {
      const result = await push.requestPermission();
      wasGranted.current = result.granted;
      setGranted(result.granted);
      if (result.granted && result.token !== undefined) pushToken.mutate({ token: result.token, platform: result.platform });
      return;
    }
    await push.openSettings();
  };

  const off = granted === false;
  return (
    <View style={styles.screen}>
      <TopBar title={copy.title} backLabel={copy.back} onBack={() => router.back()} />
      <ReadState query={query} hasData={settings !== undefined}>
        {settings ? (
          <ScrollView contentContainerStyle={styles.content}>
            {off ? (
              <View style={styles.offBanner}>
                <Text style={styles.offText}>{alertsOff.text}</Text>
                <PillButton kind="secondary" size="sm" label={alertsOff.openSettings} onPress={() => void openSettings()} />
              </View>
            ) : null}
            <ListGroup>
              {KEYS.map((key) => (
                <SwitchRow
                  key={key}
                  title={copy.rows[key].title}
                  desc={copy.rows[key].desc}
                  value={settings[key]}
                  disabled={off || !online}
                  onChange={(value) => {
                    haptics.selection();
                    void update(key, value);
                  }}
                />
              ))}
            </ListGroup>
            {subject !== undefined ? (
              <View style={styles.note}>
                <FactNote tone="muted" size={12} text={fill(copy.noteTemplate, { subject })} />
              </View>
            ) : null}
          </ScrollView>
        ) : null}
      </ReadState>
    </View>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 Alerts, AlertsOff 값 그대로).
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { paddingTop: 8, paddingHorizontal: 20, paddingBottom: 40, gap: 12 },
  // 시안 AlertsOff: padding 12px 12px 12px 16px, 가로 줄, 가운데 맞춤, gap 12, radius 20, 글 15/22
  note: { paddingHorizontal: 4 }, // 시안 Alerts: 글 padding 0 4px
  offBanner: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, paddingRight: 12, paddingLeft: 16, borderRadius: 20, backgroundColor: color.surface },
  offText: { flex: 1, fontFamily, fontSize: fontSize.body, lineHeight: 22, color: color.ink },
});
