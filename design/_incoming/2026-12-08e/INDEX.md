# 2026-12-08e 넘김: 용이끼리 탭 (DR-88, Y-36)

- 보낸 곳: 디자인 세션. 정본은 같은 폴더 `DECISIONS.md`.
- 캔버스 "AI 심부름 앱 시안"의 "용이끼리 탭 (DR-88)" 페이지.
- 크기: 390 x 844. PeerStates만 1180 x 1200.
- 새 영역 `peer` 부품 셋 (PeerThreadRow, PeerSummary, PeerTalkBar). 기존 부품 고칠 곳은 DECISIONS.md 5절 (FloatingTabBar 다섯 칸과 점, Icon `peers`, LiveCard peer 짧은 모양).
- 개발 순서: 메뉴바 다섯 칸과 탭 밀기 순서 → 부품 → 계약 → 화면.

| 보드 | 닫는 DR | 화면과 부품 | 하네스가 보여야 할 상태 |
| --- | --- | --- | --- |
| `PeerList.dc.html` | DR-88 | `peer/peer-list.md`, PeerThreadRow, FloatingTabBar(peers, badge) | 내 확인 필요 묶음, 이야기 중 둘, 메뉴바 점 |
| `PeerThread.dc.html` | DR-88 | `peer/peer-thread.md`, PeerSummary, PeerTalkBar, PeerMessage(full) | 요약 칸(사진), 말, 상대가 쓰는 중 |
| `PeerThreadAgreed.dc.html` | DR-88 | `peer/peer-thread-agreed.md`, PeerTalkBar(needs) | 내 확인 필요 판과 확인하러 가기 |
| `PeerEmpty.dc.html` | DR-88 | `peer/peer-empty.md`, PromptChip | 비었을 때 |
| `MainPeerCard.dc.html` | DR-88 | `chat/main-peer-card.md`, LiveCard(peer), 메뉴바 다섯 칸 | 짧은 카드, 이야기 보기 |
| `PeerStates.dc.html` (1180 x 1200) | DR-88 | `peer/peer-states.md`, 새 부품 셋, FloatingTabBar | 메뉴바 다섯 칸과 점, 줄 넷, 요약 칸 둘, 띠 둘, 쓰는 중과 끝남, 끝남 비었음 |
