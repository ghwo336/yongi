import { API_PREFIX, INTRO_VIDEO } from "@yongi/shared";

/**
 * 용이 소개 영상 (DR-113). 파일은 앱 번들에 넣지 않고 우리 서버가 정적 파일로 준다 (shared `INTRO_VIDEO.path`, 서버 INTRO_VIDEO_FILE).
 * 주소는 서버 주소(EXPO_PUBLIC_API_URL)에서 만든다: 새 환경 변수를 두지 않는다. 서버 주소가 비면 빈 주소 (재생 화면은 실패 모양).
 */
export function introVideoUrl(apiUrl: string): string {
  const base = apiUrl.trim().replace(/\/+$/, "");
  return base === "" ? "" : base + API_PREFIX + INTRO_VIDEO.path;
}

/** 영상 길이 (초). 나 탭과 대화 메뉴의 값 글, 재생 화면의 시간, 화면 읽기 글이 쓴다. */
export const INTRO_VIDEO_DURATION_SEC: number = INTRO_VIDEO.durationSec;

/** "0:12" (분:초 두 자리). 재생 화면 시간 글 */
export function clockText(sec: number): string {
  const whole = Math.max(0, Math.floor(sec));
  return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
}
