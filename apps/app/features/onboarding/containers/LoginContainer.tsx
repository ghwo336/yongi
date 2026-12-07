import { ScreenFrame, ScreenTitle, SignWait, TextButton, YongiAvatar, color } from "@yongi/ui";
import { useRouter } from "expo-router";
import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { common } from "../../../copy/common";
import { login, loginOffline } from "../../../copy/Login";
import { useOnline } from "../../net/use-online";
import { OfflineBand } from "../layout/OfflineBand";
import { useMe } from "../../me/hooks/use-me";
import { useBackAction } from "../hooks/use-back-action";
import { useGoNext } from "../hooks/use-go-next";
import { useLogin } from "../hooks/use-session";
import { API_ROUTES } from "@yongi/shared";
import { useServices } from "../../../lib/services";

/**
 * Login: 파우치 로그인 대기 (login.md). 화면이 뜨자마자 파우치 창을 한 번 연다 (Start가 아니라 이 화면이 연다).
 * 창을 닫았거나 서버 검증이 실패하면 화면 그대로 두고 "파우치 다시 열기"로 다시 한다 (안내 줄은 시안에 없다).
 * 뒤로(안드로이드 뒤로, iOS 쓸기)는 로그인 취소 후 Start (navigation.md "가입 화면에서 뒤로"). 열린 파우치 창을 닫고(`pouchi.logout`)
 * 화면을 떠난다. 떠난 뒤에 늦게 온 로그인 결과로는 이동하지 않고, 서버 세션이 이미 만들어졌으면 지운다. 머리의 뒤로 버튼은 시안에 없다.
 */
export function LoginContainer() {
  const router = useRouter();
  const { api, pouchi, session } = useServices();
  const loginMutation = useLogin();
  const me = useMe({ enabled: false });
  const goNext = useGoNext();
  const online = useOnline();
  const opening = useRef(false);
  // 뒤로 나갔다: 그 뒤에 늦게 온 결과로 이동하거나 파우치 창을 다시 열지 않는다
  const left = useRef(false);
  // 서버가 파우치 결과를 확인하는 중: 이때 뒤로는 막는다 (결과가 닿아 세션이 만들어지는 중에 나가지 않는다)
  const verifying = useRef(false);
  const { release } = useBackAction(() => cancel());

  const cancel = (): void => {
    if (left.current || verifying.current) return;
    left.current = true;
    void pouchi.logout().catch(() => undefined);
    release();
    if (router.canGoBack()) router.back();
    else router.replace("/start");
  };

  /**
   * 나간 뒤에 닿은 세션(A) 정리: 서버에서는 A만 거두고, 이 기기에 저장된 세션은 A일 때만 지운다.
   * 그 사이 새로 로그인한 세션(B)이나 파우치 창, 캐시는 건드리지 않는다.
   */
  const revokeLate = async (token: string): Promise<void> => {
    try {
      await api.call(API_ROUTES.authLogout, { token });
    } catch {
      // 서버 세션은 스스로 만료된다
    }
    if (session.get() === token) await session.clear();
  };

  const open = async (): Promise<void> => {
    if (opening.current || left.current) return;
    opening.current = true;
    try {
      const result = await pouchi.login();
      if (left.current) return;
      verifying.current = true;
      let created: { sessionToken: string };
      try {
        created = await loginMutation.mutateAsync(result);
      } finally {
        verifying.current = false;
      }
      if (left.current) {
        await revokeLate(created.sessionToken);
        return;
      }
      await me.refetch();
      if (left.current) {
        await revokeLate(created.sessionToken);
        return;
      }
      await goNext({ replace: true, beforeLeave: release });
    } catch {
      // 창을 닫음, 서버 검증 실패: 화면 그대로
    } finally {
      opening.current = false;
    }
  };

  useEffect(() => {
    void open();
    // 화면이 뜰 때 한 번만 연다 (open은 매 렌더 새로 만들어지지만 opening으로 겹쳐 열지 않는다)
  }, []);

  // LoginOffline 보드(DR-53): 파우치 로그인 중 연결이 끊겼다. 검정 띠와 다시 시도 (눌러도 아무 일 없는 것이 아니라 파우치 창을 다시 연다).
  if (!online) {
    return (
      <View style={styles.root}>
        <OfflineBand text={loginOffline.banner} />
        <ScreenFrame centered gap={24} bottom={<TextButton tone="muted" label={common.retry} onPress={() => void open()} />}>
          <View testID="login-offline-avatar" accessible={false} importantForAccessibility="no-hide-descendants" style={styles.avatar}>
            <YongiAvatar species="flower" size={88} />
          </View>
          <ScreenTitle size="title3" center gap={24} title={loginOffline.title} description={loginOffline.desc} />
        </ScreenFrame>
      </View>
    );
  }

  return (
    <ScreenFrame centered gap={24} bottom={<TextButton tone="muted" label={login.retry} onPress={() => void open()} />}>
      <SignWait species="flower" title={login.title} desc={login.desc} />
    </ScreenFrame>
  );
}

// DR-34: 임시. 보드 값 그대로 (LoginOffline: 회색 원 120, 흐림 0.6).
const styles = StyleSheet.create({
  root: { flex: 1 },
  avatar: { width: 120, height: 120, borderRadius: 60, alignItems: "center", justifyContent: "center", backgroundColor: color.surface, opacity: 0.6 },
});
