# 2026-12-08b 넘김: 대화 아래 흐림 (DR-84)

- 보낸 곳: 디자인 세션. 정본은 같은 폴더 `DECISIONS.md`.
- 캔버스 "AI 심부름 앱 시안": ChatKeyboard, ChatKeyboardEmpty, ChatBottomFade 보드를 고쳐 다시 올렸다 (같은 자리).

| 보드 | 닫는 DR | 화면, 부품 | 하네스가 보여야 할 상태 |
| --- | --- | --- | --- |
| `ChatKeyboard.dc.html` | DR-84 | `chat/chat-keyboard.md`, ComposerContainer | 키보드 열림, 맨 아래, 흐림 없음 |
| `ChatKeyboardEmpty.dc.html` | DR-84 | 같음 | 같음 (빈 입력창) |
| `ChatBottomFade.dc.html` | DR-62, DR-84 | `chat/main.md`, MessageList | 위로 올려 볼 때만 흐림 |
