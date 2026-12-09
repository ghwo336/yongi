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
