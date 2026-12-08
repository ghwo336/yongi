# 2026-12-08c 넘김: 대화에 사진 올리기 (DR-86)

- 보낸 곳: 디자인 세션. 정본은 같은 폴더 `DECISIONS.md`. 기획: `docs/wiki/product/photos.md`.
- 캔버스 "AI 심부름 앱 시안"의 "사진 보내기 (DR-86)" 페이지.
- 크기: 390 x 844. PhotoStates만 1180 x 1420.
- 새 부품 넷 (chat): PhotoThumb, PhotoTray, PhotoBubble, PhotoViewer. 기존 부품 고칠 곳은 DECISIONS.md 5절.
- 개발 순서: 부품과 아이콘 → 계약(7절) → 화면. 범위 질문 Q-95 ~ Q-97 답을 기다리지 않아도 보고 답하기는 시작할 수 있다.

| 보드 | 닫는 DR | 화면과 부품 | 하네스가 보여야 할 상태 |
| --- | --- | --- | --- |
| `PhotoAttach.dc.html` | DR-86 | `chat/photo-attach.md`, Composer(attach) | 사진 버튼 보통, 비활성(4장, 끊김), 누름 0.6 |
| `PhotoAttachKeyboard.dc.html` | DR-86 | `chat/photo-attach-keyboard.md`, Composer | 키보드 열림 사진 버튼 |
| `PhotoSource.dc.html` | DR-86 | `chat/photo-source.md`, Sheet, MenuRow | 시트 기본 |
| `PhotoCameraDenied.dc.html` | DR-86 | `chat/photo-camera-denied.md`, Sheet, IconBox | 카메라 거절 시트 |
| `PhotoTray.dc.html` | DR-86 | `chat/photo-tray.md`, PhotoTray, PhotoThumb, Composer(top) | 세 장 다 올림, 글 있음, 보내기 |
| `PhotoTrayUploading.dc.html` | DR-86 | `chat/photo-tray-uploading.md`, PhotoThumb | 올리는 중, 실패와 알림 한 줄, 보내기 비활성 |
| `PhotoSent.dc.html` | DR-86 | `chat/photo-sent.md`, PhotoBubble | 한 장 + 글 (사이 4), 용이 기다림 |
| `PhotoToCalendar.dc.html` | DR-86 | `chat/photo-to-calendar.md`, WriteCard(sourceNote) | 일정 카드 + 사진 출처 줄 |
| `PhotoAsk.dc.html` | DR-86 | `chat/photo-ask.md`, PhotoBubble | 세 장 격자 + 답 |
| `PhotoViewer.dc.html` | DR-86 | `chat/photo-viewer.md`, PhotoViewer | 세 장 중 둘째, 한 장 |
| `PhotoInjection.dc.html` | DR-86 | `chat/photo-injection.md` | 사진 속 지시를 따르지 않는 답 |
| `PhotoStates.dc.html` (1180 x 1420) | DR-86 | `chat/photo-states.md`, 새 부품 넷, Composer, WriteCard | 칸 셋, 버튼 비활성, 알림 셋, 두 장과 네 장, 지남과 못 불러옴, OS 카메라 창 |
