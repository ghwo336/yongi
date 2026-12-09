# 2026-12-09b 넘김: 디자인 참고 반영과 메뉴바 다섯 칸 (DR-91)

- 보낸 곳: 디자인 세션. 정본은 같은 폴더 `DECISIONS.md`.
- 캔버스 "AI 심부름 앱 시안"의 "디자인 참고 (DR-91)" 페이지. 메뉴바 고친 75장은 원래 자리에서 바뀌었다.
- 새 토큰 넷 (`design/tokens.json`), 새 부품 base/Skeleton. `pnpm ui:tokens` 다시.
- 순서: QA가 끝난 뒤. 한글 줄바꿈과 메뉴바는 작아서 먼저 해도 된다.

| 보드 | 닫는 DR | 화면과 부품 | 하네스가 보여야 할 상태 |
| --- | --- | --- | --- |
| `RefFixes.dc.html` (1180 x 960) | DR-91 | Text, PeerThreadRow, 카드 안내 줄, `design/copy.md` | 낱말 단위 줄바꿈, 이야기 중 회색, 안내 줄 하나, 만날 곳, 날짜 표기, 100ms와 150ms |
| `PressStates.dc.html` (1180 x 960) | DR-91 (DR-30 고침), DR-92 | 버튼, 목록 줄, 글자 버튼, ListGroup, LiveCard | 크기 0.97, 덮개 6%, 투명도 0.6, 비활성, 둥근 줄 덮개, 머리만 덮개 |
| `SkeletonStates.dc.html` (1180 x 1440) | DR-91, DR-92 | base/Skeleton, Errands, PeerList, MyMarket, Services, 상세 화면들 | 심부름, 용이끼리, 중고, 서비스, 상세 뼈대, 동작 줄이기 |
| `PeerList.dc.html`, `PeerStates.dc.html` | DR-91 (DR-88 보드 고침) | `peer/peer-list.md`, PeerThreadRow | 이야기 중 회색, 만날 곳, 아래 안내 줄 없음 |
| (넷 칸 메뉴바였던 75장, 원래 폴더) | DR-91 | FloatingTabBar | 다섯 칸 |
