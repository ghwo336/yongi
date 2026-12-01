import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

/** 푸시 권한과 토큰 (structure.md `lib/push.ts`). */
export type PushPermission = { granted: boolean; token?: string; platform: "ios" | "android" };

export type PushAdapter = {
  /** OS 알림 권한을 이미 물었는가 (navigation.md "알림 권한을 아직 안 물음"). */
  hasAsked(): Promise<boolean>;
  /** OS 권한 창을 띄운다. 허락이면 토큰도 준다 (못 받으면 token 없이 granted만, 다음에 앱이 앞으로 올 때 다시 등록한다). */
  requestPermission(): Promise<PushPermission>;
};

const platform: "ios" | "android" = Platform.OS === "ios" ? "ios" : "android";

export const push: PushAdapter = {
  async hasAsked() {
    const current = await Notifications.getPermissionsAsync();
    return current.status !== Notifications.PermissionStatus.UNDETERMINED;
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
