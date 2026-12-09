# 2026-12-09 넘김: 용이가 일하는 중 보이기 (DR-90)

- 보낸 곳: 디자인 세션. 정본은 같은 폴더 `DECISIONS.md`.
- 캔버스 "AI 심부름 앱 시안"의 "일하는 중 (DR-90)" 페이지.
- 크기: 390 x 844. ChatWaitStates만 1180 x 920. 메뉴바는 다섯 칸 (DR-88).
- 순서: 지금 QA가 끝난 뒤. 계약(activity, stop) → 부품(WorkLine, SendNote, Bubble waiting, Composer stop) → 대화 화면.

| 보드 | 닫는 DR | 화면과 부품 | 하네스가 보여야 할 상태 |
| --- | --- | --- | --- |
| `ChatWaitStart.dc.html` | DR-90 | `chat/chat-wait-start.md`, Bubble(waiting), Composer(stop) | 보내자마자 점, 멈추기 버튼 |
| `ChatWaitActivity.dc.html` | DR-90 | `chat/chat-wait-activity.md`, WorkLine | 점 + 하는 일 한 줄 |
| `ChatWaitSlow.dc.html` | DR-90 | `chat/chat-wait-slow.md`, WorkLine(slow) | 8초 둘째 줄 |
| `ChatStreaming.dc.html` | DR-90 | `chat/chat-streaming.md`, Bubble, WorkLine(dots) | 쓰던 말풍선 아래 한 줄과 작은 점 |
| `ChatStopped.dc.html` | DR-90 | `chat/chat-stopped.md`, SendNote(stopped) | 멈췄어요, 마이크로 돌아옴 |
| `ChatSendFailed.dc.html` | DR-90 | `chat/chat-send-failed.md`, SendNote(failed) | 답을 받지 못했어요 · 다시 보내기 |
| `ChatWaitStates.dc.html` (1180 x 920) | DR-90 | `chat/chat-wait-states.md`, 위 부품 전부 | 시간 순서, 하는 일 목록, 버튼 넷, 중간 일, 멈춤과 못 받음 |
