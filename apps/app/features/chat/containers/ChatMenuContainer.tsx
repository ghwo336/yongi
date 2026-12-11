import { ListGroup, MenuRow, Sheet, color, fontFamilyFor, fontSize } from "@yongi/ui";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "expo-router";
import { useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { chatMenu as copy } from "../../../copy/ChatMenu";
import { introVideo as introCopy } from "../../../copy/IntroVideo";
import { fill } from "../../../lib/fill";
import { INTRO_VIDEO_DURATION_SEC } from "../../../lib/intro-video";
import { useServices } from "../../../lib/services";
import { usePausePrepare } from "../../errands/hooks/use-errand-actions";
import { useOnline } from "../../net/use-online";
import { permsKey, usePerms } from "../../perms/hooks/use-perms";
import { useSignStore } from "../../sign/sign-store";

/**
 * 대화 메뉴 시트 (chat-menu.md): 연결된 서비스, 내 권한, 모두 멈추기, 용이 소개 보기. 줄은 고정 글.
 * 이동 줄은 시트를 닫고 간다. 모두 멈추기는 확인 창 없이 멈춤 prepare 뒤 서명 화면으로 (내 권한 탭의 같은 줄과 같은 일).
 * 이미 체인에서 멈춘 상태면 내 권한 탭(Paused)으로만 보낸다. 끊김이면 서버를 부르는 줄만 비활성.
 * "도움말" 자리는 "용이 소개 보기"로 바뀌었다 (DR-113): 값은 영상 길이, 누르면 시트를 닫고 재생 화면.
 */
export function ChatMenuContainer() {
  const router = useRouter();
  const online = useOnline();
  const { haptics } = useServices();
  const perms = usePerms();
  const pausePrepare = usePausePrepare();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const working = useRef(false);

  const go = (path: "/me/services" | "/perms" | "/me/intro-video"): void => {
    if (working.current) return;
    router.dismiss();
    // 내 권한은 탭이라 쌓지 않고 탭으로 간다 (DR-99, 탭 위에 쌓인 탭 화면이 없어야 한다)
    if (path === "/perms") router.navigate(path);
    else router.push(path);
  };

  const stopAll = async (): Promise<void> => {
    if (working.current || !online) return;
    if (perms.data?.paused.chain === true) {
      go("/perms");
      return;
    }
    working.current = true;
    setBusy(true);
    haptics.impactLight();
    try {
      const step = await pausePrepare(true);
      // 서버 멈춤은 prepare에서 바로 걸린다: 서명을 취소해도 내 권한 탭이 바뀌어야 한다
      void queryClient.invalidateQueries({ queryKey: permsKey });
      router.dismiss();
      useSignStore.getState().begin({ step, complete: { kind: "pause" } });
      router.push("/sign");
    } catch {
      // 거절이나 응답 없음: 시트 그대로 (자동 재시도 없음)
    } finally {
      working.current = false;
      setBusy(false);
    }
  };

  return (
    <Sheet onClose={() => router.dismiss()}>
      <View style={styles.body}>
        <Text accessibilityRole="header" style={styles.title}>
          {copy.title}
        </Text>
        <ListGroup>
          <MenuRow icon="link" label={copy.services} onPress={() => go("/me/services")} />
          <MenuRow icon="shield" label={copy.perms} onPress={() => go("/perms")} />
          <MenuRow icon="pause" label={copy.stopAll} tone="danger" disabled={(!online && perms.data?.paused.chain !== true) || busy} onPress={() => void stopAll()} />
          <MenuRow icon="play" label={introCopy.row} value={fill(introCopy.durationTemplate, { sec: String(INTRO_VIDEO_DURATION_SEC) })} onPress={() => go("/me/intro-video")} />
        </ListGroup>
      </View>
    </Sheet>
  );
}

// DR-34: 임시. 화면 틀과 제목 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 ChatMenu 값 그대로: 제목 22 / 30 / 700, 아래 간격 18).
const styles = StyleSheet.create({
  body: { gap: 18 },
  title: { fontFamily: fontFamilyFor("700"), fontSize: fontSize.title3, lineHeight: 30, color: color.ink },
});
