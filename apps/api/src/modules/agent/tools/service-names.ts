/**
 * 서비스 이름 글 (시안 Services 보드: "주문 서비스", "예약 서비스"). 보드에 없는 서비스는 이름이 없어 이 칸을 비워 두고
 * 카드와 도구는 "서비스"로 쓴다 (이름을 지어내지 않는다, 보고 대상: 구독, 열차 서비스 이름).
 */
const NAMES: Readonly<Record<string, string>> = {
  "order-mock": "주문 서비스",
  "reservation-mock": "예약 서비스",
};

export function serviceNameOf(serviceId: string): string {
  return NAMES[serviceId] ?? "서비스";
}
