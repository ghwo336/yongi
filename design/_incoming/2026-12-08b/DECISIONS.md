# 2026-12-08b 결정 (정본): 대화 아래 흐림 (DR-84)

호재 님 피드백 (2026-12-08): 대화 맨 아래 말풍선이 하얗게 흐려져 보기 싫다. 키보드가 열렸을 때 마지막 말풍선이 입력창 위 흰 흐림(24)에 덮였다. 키보드가 닫혔을 때도 목록 아래 여백 170이 흐림 자리(흰 바탕 150 + 흐림 56 = 206)보다 작아 마지막 말풍선 아래쪽 36이 흐려진다.

## 규칙
- **맨 아래에 있을 때(쉬는 상태)는 흐림이 없다.** 어떤 말풍선, 카드도 흐림에 덮이지 않는다. 키보드 닫힘은 바닥 흰 바탕(150)만, 키보드 열림은 입력창 칸 흰 바탕만 남는다.
- **위로 올려 볼 때만 흐림이 나타난다.** 목록이 맨 아래에서 4보다 멀어지면 (FlatList inverted라 `contentOffset.y > 4`) 흐림 투명도 0 → 1, 120ms. 맨 아래로 돌아오면 1 → 0, 120ms. 동작 줄이기면 바로 바뀐다. 흐림 높이는 그대로 (키보드 닫힘 56, 열림 24).
- 새 글이 와서 맨 아래로 내려가면 흐림도 같이 사라진다.
- 흐림 모양은 그대로: `transparent`에서 `#FFFFFF` (`color.bg`)로, 위에서 아래로.
- 마지막 말풍선과 입력창 사이: 키보드 열림 8 그대로 (ChatKeyboard 보드), 키보드 닫힘은 목록 아래 여백 170 그대로 (흰 바탕 150 위 20).

## 보드
| 보드 | 바뀐 것 |
| --- | --- |
| `ChatKeyboard.dc.html` | 입력창 위 흐림 뺌 (맨 아래 상태) |
| `ChatKeyboardEmpty.dc.html` | 같음 |
| `ChatBottomFade.dc.html` | 위로 올려 본 상태임을 적음. 흐림 모양은 그대로 |

## 고칠 곳 (개발)
- `apps/app/features/chat/containers/ComposerContainer.tsx`: 흐림 두 개(`fade`의 그라데이션 부분, `openFade`)를 "맨 아래 아님"일 때만 보이게. 흰 바탕 150은 늘 그대로.
- 목록이 맨 아래인지는 MessageList가 알려 준다: `onAtBottomChange?: (atBottom: boolean) => void` (onScroll, `scrollEventThrottle` 16, 경계 4). 부품 문서 `docs/wiki/tech/app/ui/chat/MessageList.md`.
- 하네스와 캡처: 대화 맨 아래(흐림 없음), 위로 올림(흐림 있음) 두 장, 키보드 닫힘과 열림 각각.
