import { Linking } from "react-native";

/**
 * 기기 기능 어댑터 (structure.md `lib/`: 플랫폼 분기와 네이티브 모듈은 여기서만). 컨테이너는 `useServices()`로 받아 부른다.
 * 진동, 클립보드는 네이티브 모듈(expo-haptics, expo-clipboard)이 이 앱에 아직 없어 기본 구현이 아무것도 하지 않는다.
 * 모듈이 들어오면 이 파일의 기본 구현만 바꾼다 (보고에 적었다).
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

export const haptics: HapticsAdapter = {
  impactLight: () => undefined,
  success: () => undefined,
  warning: () => undefined,
  selection: () => undefined,
};

export const clipboard: ClipboardAdapter = { copy: () => Promise.resolve() };

export const links: LinksAdapter = {
  openExternal: (url) => Linking.openURL(url),
  openTel: (number) => Linking.openURL("tel:" + number),
};
