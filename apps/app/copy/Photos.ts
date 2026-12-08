/**
 * 대화 사진 글 (DR-86: PhotoAttach, PhotoSource, PhotoCameraDenied, PhotoTray, PhotoTrayUploading, PhotoSent, PhotoViewer, PhotoStates 보드와 화면 문서).
 * 보드에 없는 읽기 글(접근성 라벨 중 `thumbLabel` 등)은 부품 문서 예시 글 그대로다.
 */
export const photos = {
  /** Composer 사진 버튼 (PhotoAttach) */
  attachLabel: "사진 보내기",
  /** PhotoSource 시트 */
  sourceTitle: "사진 보내기",
  sourceAlbum: "앨범에서 고르기",
  sourceCamera: "사진 찍기",
  sourceHint: "한 번에 4장까지 보낼 수 있어요. 위치 정보는 지우고 보내요.",
  /** PhotoCameraDenied 시트 */
  deniedTitle: "카메라를 쓸 수 없어요",
  deniedBody: "설정에서 카메라를 켜면 사진을 찍어 보낼 수 있어요. 앨범에서 고르기는 그대로 쓸 수 있어요.",
  deniedSettings: "설정 열기",
  deniedAlbum: "앨범에서 고르기",
  /** PhotoThumb 읽기 글 (부품 문서: "사진 2", "빼기", "다시 올리기") */
  thumbLabelTemplate: "사진 {n}",
  removeLabel: "빼기",
  retryUploadLabel: "다시 올리기",
  /** 알림 한 줄 (PhotoStates: 실패 > 크기 > 장수 순, 하나만) */
  noteFailed: "1장을 못 올렸어요. 사진을 눌러 다시 올리거나 빼 주세요.",
  noteTooLarge: "20MB가 넘는 사진은 보낼 수 없어요.",
  noteTooMany: "한 번에 4장까지예요. 앞의 4장만 넣었어요.",
  /** 시간당, 하루 한도 (CHAT_PHOTO_LIMIT, photo-tray-uploading.md) */
  noteLimit: "지금은 사진을 더 보낼 수 없어요. 잠시 뒤 다시 해 주세요.",
  /** PhotoBubble (부품 문서: "사진 3장, 크게 보기") */
  bubbleLabelTemplate: "사진 {n}장, 크게 보기",
  expiredLabel: "보관 기간이 지난 사진이에요",
  failLabel: "못 불러왔어요",
  retryLoadLabel: "다시 불러오기",
  /** WriteCard 출처 줄: 사진에서 읽은 값으로 만든 카드에만 (PhotoToCalendar) */
  sourceNote: "사진에서 읽었어요. 날짜와 시간이 맞는지 봐 주세요.",
  /** PhotoViewer */
  closeLabel: "닫기",
  counterTemplate: "{i} / {n}",
} as const;
