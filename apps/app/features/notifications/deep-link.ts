/**
 * 푸시의 `deepLink`를 앱 안 경로로 (notifications.md "여는 곳"): 심부름 링크(`errands/<id>`)는 상세로, 그 밖(대화, 정기 결제 하루 전,
 * 알 수 없는 것)은 대화 탭으로. 서버는 `yongi://errands/<id>`, `yongi://chat`, `errands/<id>` 모양을 모두 보낸다.
 * 푸시를 열어도 결제나 전화는 실행하지 않는다 (확인 카드가 유일한 입구): 여기서는 화면만 연다.
 */
export function routeForDeepLink(link: string): { pathname: string; params?: Record<string, string> } {
  const path = link.replace(/^yongi:\/\//, "").replace(/^\/+/, "").replace(/[?#].*$/, "");
  const parts = path.split("/").filter(Boolean);
  if (parts[0] === "errands" && parts[1] !== undefined && parts[1] !== "") {
    let id: string;
    try {
      id = decodeURIComponent(parts[1]);
    } catch {
      return { pathname: "/" }; // 깨진 칸 값은 열지 않고 대화로
    }
    return { pathname: "/errands/[id]", params: { id } };
  }
  return { pathname: "/" };
}
