// design: Perms.dc.html 2026-11-30b
// design: PermsEmpty.dc.html 2026-11-30b
// design: Paused.dc.html 2026-11-30b
// design: PausedHalf.dc.html 2026-11-30b
import { PermsTabContainer } from "../../features/perms/containers/PermsTabContainer";

/** 내 권한 탭 (Perms, PermsEmpty, Paused, PausedHalf 갈래는 컨테이너 안, 서버 `paused`와 목록으로 고른다). 조립만. */
export default function PermsRoute() {
  return <PermsTabContainer />;
}
