import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Linking, Platform } from "react-native";

/** 푸시 권한과 토큰 (structure.md `lib/push.ts`). */
export type PushPermission = { granted: boolean; token?: string; platform: "ios" | "android" };

export type PushAdapter = {
  /** OS 알림 권한을 이미 물었는가 (navigation.md "알림 권한을 아직 안 물음"). */
  hasAsked(): Promise<boolean>;
  /** OS 권한 창을 띄운다. 허락이면 토큰도 준다 (못 받으면 token 없이 granted만, 다음에 앱이 앞으로 올 때 다시 등록한다). */
  requestPermission(): Promise<PushPermission>;
  /** 지금 OS 알림 권한이 켜져 있는가 (물은 적 없으면 꺼짐으로 본다). 알림 설정 화면이 들어올 때와 앱이 앞으로 올 때 읽는다. */
  isGranted(): Promise<boolean>;
  /** OS 설정의 이 앱 화면을 연다 (플랫폼 분기는 이 파일 안). */
  openSettings(): Promise<void>;
  /** 알림을 눌러 앱이 열렸다: 서버가 푸시 데이터에 실은 `deepLink` 글을 준다. 돌려주는 함수로 듣기를 멈춘다. */
  onOpened(listener: (deepLink: string) => void): () => void;
  /** 앱이 꺼져 있다가 알림을 눌러 켜졌으면 그 알림의 `deepLink` (한 번만). */
  initialOpened(): Promise<string | undefined>;
};

/** 앱이 앞에 떠 있을 때 온 푸시는 OS 알림으로 띄우지 않는다 (notifications.md, 같은 일은 대화 카드가 알린다). */
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: false, shouldPlaySound: false, shouldSetBadge: false }),
});

const deepLinkOf = (response: Notifications.NotificationResponse | null | undefined): string | undefined => {
  const link = (response?.notification.request.content.data as { deepLink?: unknown } | undefined)?.deepLink;
  return typeof link === "string" ? link : undefined;
};

const platform: "ios" | "android" = Platform.OS === "ios" ? "ios" : "android";

export const push: PushAdapter = {
  async hasAsked() {
    const current = await Notifications.getPermissionsAsync();
    return current.status !== Notifications.PermissionStatus.UNDETERMINED;
  },
  async isGranted() {
    const current = await Notifications.getPermissionsAsync();
    return current.granted;
  },
  async openSettings() {
    await Linking.openSettings();
  },
  onOpened(listener) {
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const link = deepLinkOf(response);
      if (link !== undefined) listener(link);
    });
    return () => subscription.remove();
  },
  async initialOpened() {
    return deepLinkOf(await Notifications.getLastNotificationResponseAsync());
  },
  async requestPermission() {
    const result = await Notifications.requestPermissionsAsync();
    if (!result.granted) return { granted: false, platform };
    try {
      const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
      const token = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
      return { granted: true, token: token.data, platform };
    } catch {
      return { granted: true, platform };
    }
  },
};
