# 2026-12-08d 넘김: 탭 사이 좌우 밀기 (DR-87)

- 보낸 곳: 디자인 세션. 정본은 같은 폴더 `DECISIONS.md`. 동작 값은 `docs/wiki/design/ux/motion.md` "탭 사이 밀기 (DR-87)" 절에 넣었다.
- 캔버스 "AI 심부름 앱 시안"의 "탭 밀기 (DR-87)" 페이지.
- 새 부품 없음. 탭 틀 컨테이너와 기존 부품 규칙 한 줄씩 (DECISIONS.md 4절).

| 보드 | 닫는 DR | 화면과 부품 | 하네스가 보여야 할 상태 |
| --- | --- | --- | --- |
| `TabSwipeSteps.dc.html` (1180 x 1420) | DR-87 | `(tabs)/_layout` 탭 틀, FloatingTabBar, `design/ux/motion.md`, `design/ux/navigation.md` | 하네스 없음 (앱 캡처): 밀기 중간 30%, 넘어간 뒤 표시 바뀜, 덜 밀고 돌아옴, 끝 탭 저항, 동작 줄이기 |
| `TabSwipeZones.dc.html` (1180 x 940) | DR-87 | 대화 탭(Composer 제외), 키보드 열림, PhotoStrip, 심부름 탭 SegmentTabs | 하네스 없음 (앱 캡처): 시작 자리, 키보드 열림 꺼짐, 가로 목록 이김, SegmentTabs 누르기만 |
