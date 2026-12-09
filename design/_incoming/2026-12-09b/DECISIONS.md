# 2026-12-09b 결정 (정본): 디자인 참고 반영과 메뉴바 다섯 칸 (DR-91)

호재 님 (2026-12-09): "다 해 주고 고를 만한 것도", "탭이 4개인 화면들 전부 업데이트". 참고: `~/Desktop/Design-Ref/oh-my-design` (hangul, omd-feel, omd-restraint 규칙, 당근과 토스 기록). 모두 Claude 제안 (디자인 세션), 호재 님 요청 범위 안.

## 1. 메뉴바 다섯 칸 (DR-88 맞추기)
- 캔버스와 `design/_incoming/` 보드 중 넷 칸 메뉴바 75장을 다섯 칸(대화, 심부름, 용이끼리, 권한, 나)으로 고쳤다. 칸 사이 6 → 4. 다른 곳은 그대로. 같은 이름 보드가 여러 날짜 폴더에 있으면 모두 고쳤다.
- 탭 밀기 보드(TabSwipeSteps, TabSwipeZones, `2026-12-08d/`)도 다섯 칸으로 다시 그렸다.

## 2. 한글 줄바꿈
- 앱: 글자 부품(`packages/ui/src/Text.tsx`) `Text`, `TextInput` 기본값에 iOS `lineBreakStrategyIOS="hangul-word"` (props로 덮을 수 있게). Android 같은 설정이 있는지 확인, 없으면 알려 주기.
- 보드: 말풍선과 카드 글은 `word-break: keep-all` (이 넘김부터).

## 3. 꽃색은 사람이 할 일에만
- 한 화면에 꽃색은 사람이 눌러야 할 것(주 버튼, "내 확인 필요", 메뉴바 점)에만. 진행 표시는 회색. 내 말풍선 색은 나를 나타내는 색이라 예외.
- 바로 고칠 곳: PeerThreadRow "이야기 중" 점과 글 꽃색 → `muted` (PeerList, PeerStates 보드 고침).

## 4. 안내 줄은 한 화면(카드)에 하나
- 자물쇠, 방패 아이콘 줄은 한 카드(화면)에 하나. 나머지 사실은 아이콘 없이 회색 글 한 문장. 빨강과 경고 아이콘은 진짜 막힘과 실패에만.
- 바로 고칠 곳: PeerList 맨 아래 "돈이 오가는 일은…" 줄 뺌 (이야기 화면 요약 칸에 이미 자물쇠 줄이 있다).
- 새 카드를 그릴 때의 규칙이다. 지금 보드 중 한 카드에 둘 이상인 곳은 없다 (BlockedMore, BlockedMore2는 한 보드에 카드 둘이라 각 하나).

## 5. 만날 곳은 늘 보이게
- PeerThreadRow 제목 줄 끝에 " · {만날 곳}" (`title`에 서버가 붙여 준다, 없으면 없음). MarketRow `sub`에도 만날 곳을 먼저 ("합정역 · 180,000원"). 거래 카드는 지금도 있다.

## 6. 목록 불러오는 중: 뼈대 (새 부품 `base/Skeleton`)
- 모양을 미리 아는 목록(심부름, 용이끼리, 내 중고 거래, 노트 가지, 연결된 서비스)은 첫 불러오기가 300ms를 넘으면 가운데 점 대신 최종 모양 그대로의 뼈대. 색 `color.skeleton` #E9EBEE, 모서리는 최종 부품 값.
- 움직임: 투명도 0.5 ↔ 1, 1.2초. 반짝임 없음. 동작 줄이기 0.6 고정. 한 번 뜨면 최소 500ms.
- 점(PulseDots)은 용이를 기다릴 때(DR-90), 시트 안(SheetState), 대화 기록 첫 불러오기, 목록 다음 쪽에만 남긴다.

## 7. 누름 모양 (DR-30 고침)
| 무엇 | 누르는 동안 | 시간 |
| --- | --- | --- |
| 버튼과 눌리는 카드: BlockButton, PillButton, 입력창 원 버튼, 메뉴바 칸, PromptChip, 진행 카드, 사진 말풍선 | 크기 0.97 | 누를 때 100ms, 뗄 때 150ms, ease-out |
| 목록 줄: MenuRow, ErrandRow, PeerThreadRow, NoteListRow, SearchHit, SourceRow, MarketRow, OptionRow, RadioRow | 줄 전체에 ink 6% 덮개 (`color.pressOverlay`), 크기 그대로 | 바로 켜고 150ms로 끈다 |
| 글자 버튼, 아이콘 버튼, 링크: TextButton, TopBar 뒤로와 오른쪽 글, 시트 안 "다시 시도", ChatMark | 투명도 0.6 (그대로) | 그대로 |
- 동작 줄이기: 크기 변화 없이 투명도 0.6. 비활성과 진행 중은 누름 반응 없음 (DR-30 그대로).

## 8. 움직임 50ms 단위, 날짜 표기
- 마이크 ↔ 보내기 120ms → 100ms. 대화 아래 흐림(DR-84) 120ms → 150ms.
- 날짜 괄호 붙여 쓰기 "12월 12일(금)". 범위 물결 붙여 쓰기 "10:00~18:00".

## 9. 토큰 (design/tokens.json 에 더했다)
- `color.pressOverlay`: rgba(30,35,32,0.06). `color.skeleton`: #E9EBEE.
- `motion.press`: { scale: 0.97, inMs: 100, outMs: 150 }. `motion.skeleton`: { from: 0.5, to: 1, durationMs: 1200, reducedMotionOpacity: 0.6, minVisibleMs: 500, delayMs: 300 }.

## 10. 부품 고칠 곳 (문서를 덮어쓰지 않았다)
| 부품 | 고칠 것 |
| --- | --- |
| Text (packages/ui/src/Text.tsx) | 2절 |
| BlockButton, PillButton, PromptChip, FloatingTabBar 칸, Composer 원 버튼, LiveCard(눌리는 경우), PhotoBubble | 누름 크기 0.97 (`motion.press`) |
| MenuRow, ErrandRow, PeerThreadRow, NoteListRow, SearchHit, SourceRow, MarketRow, OptionRow, RadioRow | 누름 덮개 `color.pressOverlay` |
| PeerThreadRow | "이야기 중" `muted`. 제목 줄 만날 곳 |
| MarketRow | `sub` 앞에 만날 곳 (부르는 쪽 글) |
| PulseDots | 쓰는 곳 표에서 "화면 내용 자리 가운데 불러오기"는 대화 기록 첫 불러오기에만 |
| Composer | 마이크 ↔ 보내기 100ms |
| ComposerContainer | 흐림 150ms |
| 새 base/Skeleton | 문서 `docs/wiki/tech/app/ui/base/Skeleton.md` |

## 11. 위키 고친 곳
`design/ux/feedback.md` "누름", `design/ux/waiting-and-failure.md` "불러오기", `design/ux/motion.md` 표, `design/copy.md` 날짜 표기.

## 12. DR-92 답 (2026-12-09, 디자인 세션)
보드: `PressStates` 타일 두 개 더 (둥근 줄의 덮개, 눌리는 곳만 반응), `SkeletonStates` 타일 세 개 더 (내 중고 거래, 연결된 서비스, 상세 첫 불러오기).

| 질문 | 답 |
| --- | --- |
| 둥근 줄 누르면 덮개가 네모로 삐져나옴 | 덮개는 눌린 줄의 모양 안에만 그린다. ListGroup 안 첫 줄은 위 두 모서리, 끝 줄은 아래 두 모서리를 묶음 모서리(16)와 같게 하고, 한 줄뿐이면 네 모서리 모두. 묶음 바깥은 `overflow: hidden`. 혼자 둥근 줄(OptionRow, RadioRow, SourceRow)은 그 줄의 모서리 값 |
| 1. 내 중고 거래, 연결된 서비스 뼈대 | 개발 임시 값을 정본으로. 내 중고 거래: 사진 56 모서리 12, 글 줄 140x12와 100x10, 상태 44x12, 5줄. 연결된 서비스: 아이콘 40 모서리 12, 글 줄 120x12와 150x10 (180은 좁은 폭에서 버튼과 겹쳐 150), 버튼 56x34 모서리 17, 묶음 3줄과 2줄. 노트 가지는 앱 화면이 생길 때 같은 규칙으로 |
| 2. 상세 화면 첫 불러오기 점 | 공통 상세 뼈대 하나로 바꾼다: 위 아이콘 56 모서리 16, 제목 줄 160x16, 부제 줄 110x11, 회색 판(모서리 20) 안 이름 70x11과 값 90x11 4줄, 아래 버튼 자리 54 높이. 심부름 상세, 영수증, 열차표, 지갑, 권한 고치기 모두 이것. 가운데 점(ContentLoading)은 대화 기록 첫 불러오기에만 |
| 3. MarketRow 부제 "보여 줄 가격" 앞글 빼기 | 맞다. "{만날 곳} · {가격}", 만날 곳이 없으면 가격만 |
| 4. Composer 사진 버튼 0.97 | 아니다. 바탕 없는 아이콘 버튼이라 투명도 0.6. 0.97은 채운 원(마이크, 보내기, 멈추기)만 |
| 5. LiveCard 머리만 눌리는데 카드 전체가 줄어듦 | 아니다. 눌리는 머리 줄에만 덮개 6%(카드 안쪽 모서리 14), 카드는 줄지 않는다. 0.97은 카드 전체가 한 번에 눌리는 것만 (사진 말풍선 등) |
| 6. 심부름 뼈대 줄 간격 10 vs 12 | 보드가 틀렸다. 실제 ErrandRow 12를 따른다. 뼈대 값은 언제나 실제 부품 값을 따른다 |
| 7. MarketRow "이야기 중" 꽃색 | 회색(`muted`). 3절 규칙(꽃색은 사람이 할 일에만)은 PeerThreadRow만이 아니라 진행 표시 모두 |

부품 고칠 곳 (10절 보탬): ListGroup (첫 줄, 끝 줄 덮개 모서리), Composer 사진 버튼 (투명도 0.6), LiveCard (머리만 덮개, 크기 그대로), MarketRow (이야기 중 muted), 새 공통 상세 뼈대 (`base/Skeleton` 문서의 "상세" 변형).
