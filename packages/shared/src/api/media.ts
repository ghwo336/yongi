/**
 * 용이 소개 영상 (DR-113). 영상 파일은 저장소와 앱 번들에 넣지 않고 api가 정적 파일로 내보낸다 (서버 INTRO_VIDEO_FILE).
 * `path`는 접두사 `/api` 뒤 경로다. 인증 없음 (공개 소개 영상, 앱의 영상 재생기는 세션 머리글을 싣지 않는다).
 * 파일을 바꿔 길이가 바뀌면 `durationSec`도 같이 바꾼다 (나 탭과 대화 메뉴의 "52초", 재생 화면 시간, 화면 읽기 글이 이 값을 쓴다).
 */
export const INTRO_VIDEO = { path: "/media/intro.mp4", durationSec: 52 } as const;
