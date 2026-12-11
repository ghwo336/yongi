/**
 * 용이 소개 영상 (DR-113). 보드: design/_incoming/2026-12-11/MeIntroRow.dc.html, IntroVideoPlayer.dc.html, IntroVideoStates.dc.html.
 * 정본 글: 같은 폴더 DECISIONS.md 2절. `{sec}`은 영상 길이 (shared INTRO_VIDEO.durationSec).
 */
export const introVideo = {
  /** 나 탭과 대화 메뉴 시트의 줄 */
  row: "용이 소개 보기",
  /** 줄의 값 "52초" */
  durationTemplate: "{sec}초",
  close: "닫기",
  /** 소리가 켜져 있을 때 소리 버튼 (보드 aria-label) */
  mute: "소리 끄기",
  /** 소리가 꺼져 있을 때 소리 버튼. 보드에 없다 (확인 필요: 디자인 세션, DR-113 뒤 질문) */
  unmute: "소리 켜기",
  /** 가운데 재생, 멈춤과 진행 막대의 화면 읽기 이름. 보드에 없다 (확인 필요: 디자인 세션) */
  play: "재생",
  pause: "멈춤",
  seek: "재생 위치",
  /** "0:12 / 0:52" */
  timeTemplate: "{now} / {total}",
  failedTitle: "영상을 불러오지 못했어요",
  failedSub: "인터넷 연결을 확인하고 다시 시도해 주세요",
  retry: "다시 시도",
  /** {name} = 내 용이 이름 (user.yongiName) */
  askTemplate: "{name}에게 시켜 보기",
  replay: "다시 보기",
  /** 열면 화면 읽기가 한 번 읽는 영상 설명 (영상에 말이 없어서) */
  descriptionTemplate:
    "용이 소개 영상, {sec}초. 말로 시키면 용이가 주문, 예약, 기차표, 가게 전화, 중고 거래를 대신 다녀와요. 돈은 정한 한도 안에서만 쓰고, 넘으면 먼저 물어봐요.",
} as const;
