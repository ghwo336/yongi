import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { Linking } from "react-native";

/**
 * 기기 기능 어댑터 (structure.md `lib/`: 플랫폼 분기와 네이티브 모듈은 여기서만). 컨테이너는 `useServices()`로 받아 부른다.
 * 진동은 expo-haptics, 클립보드는 expo-clipboard (새 개발 빌드가 필요하다). 진동 실패(기기가 지원하지 않음)는 조용히 넘긴다.
 */
export type HapticsAdapter = {
  /** 돈, 전화, 서명이 시작되는 주 버튼 (feedback.md: impact light) */
  impactLight(): void;
  /** 다녀옴 판정 (notification success) */
  success(): void;
  /** 막힘, 못 감 판정 (notification warning) */
  warning(): void;
  /** 복사, 스위치 (selection) */
  selection(): void;
};

export type ClipboardAdapter = { copy(text: string): Promise<void> };
export type LinksAdapter = { openExternal(url: string): Promise<void>; openTel(number: string): Promise<void> };

const quiet = (run: () => Promise<void>): void => {
  try {
    void run().catch(() => undefined);
  } catch {
    // 네이티브 모듈이 없는 빌드: 진동 없이 계속
  }
};

export const haptics: HapticsAdapter = {
  impactLight: () => quiet(() => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)),
  success: () => quiet(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)),
  warning: () => quiet(() => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)),
  selection: () => quiet(() => Haptics.selectionAsync()),
};

export const clipboard: ClipboardAdapter = { copy: async (text) => void (await Clipboard.setStringAsync(text)) };

export const links: LinksAdapter = {
  openExternal: (url) => Linking.openURL(url),
  openTel: (number) => Linking.openURL("tel:" + number),
};
