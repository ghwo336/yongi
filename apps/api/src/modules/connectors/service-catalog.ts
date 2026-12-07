import type { IconName } from "@yongi/shared";

/**
 * 연결된 서비스 화면의 행 글 (Services, ServiceDisconnect 보드). 서버가 쓴다 (앱은 받은 글을 그린다).
 * 보드에 있는 행만 둔다 (Gmail, 고속버스는 1차 범위 밖이라 없다). 순서는 응답 순서.
 * `connector`가 있는 행은 연결 레지스트리의 서비스, 없는 행(전화)은 연결이 아니라 서버 기능이다.
 */
export type CatalogEntry = {
  id: string;
  name: string;
  desc: string;
  icon: IconName;
  group: "schedule" | "transport" | "errand" | "call";
  groupLabel: string;
  /** 사용자가 계정을 연결해야 쓰는 서비스인가 (구글 캘린더). 나머지는 항상 켜져 있다. */
  accountProvider?: "google-calendar";
};

export const SERVICE_CATALOG: readonly CatalogEntry[] = [
  { id: "google-calendar", name: "구글 캘린더", desc: "일정 보고 미리 챙기기", icon: "reserve", group: "schedule", groupLabel: "일정과 메일", accountProvider: "google-calendar" },
  { id: "transport-mock", name: "KTX", desc: "열차표 조회와 예매", icon: "train", group: "transport", groupLabel: "교통" },
  { id: "reservation-mock", name: "예약 서비스", desc: "식당 예약, 보증금", icon: "reserve", group: "errand", groupLabel: "예약과 주문" },
  { id: "order-mock", name: "주문 서비스", desc: "음식 주문", icon: "order", group: "errand", groupLabel: "예약과 주문" },
  { id: "call", name: "전화 걸기", desc: "AI라고 먼저 밝히고, 용이 번호로 걸어요", icon: "phone", group: "call", groupLabel: "전화" },
];

/** 서비스 끊기 화면의 용이 말 (DR-45). */
export function disconnectSay(serviceName: string): string {
  return serviceName + " 연결을 끊었어용. 언제든 다시 켤 수 있어용.";
}

/** 끊기 시트 글 (ServiceDisconnect 보드: 지우는 것, 멈추는 것, 그대로인 것). 서비스마다 멈추는 일이 달라 서버가 쓴다. */
export const GOOGLE_DISCONNECT = {
  title: "구글 캘린더 연결을 끊을까요?",
  /** 용이 한마디 (DR-45): "{서비스} 연결을 끊었어용. 언제든 다시 켤 수 있어용." */
  say: disconnectSay("구글 캘린더"),
  lines: [
    { label: "지우는 것", value: "받아 둔 연결 정보" },
    { label: "멈추는 것", value: "일정 보고 미리 챙기기" },
    { label: "그대로인 것", value: "지난 심부름 기록" },
  ],
} as const;
