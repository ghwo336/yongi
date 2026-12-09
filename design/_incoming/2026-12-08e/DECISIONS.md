# 2026-12-08e 결정 (정본): 용이끼리 탭 (DR-88, Y-36)

호재 님 (2026-12-08): "a to a 할 곳은 탭을 새로 하나 만들어서, 계속 다른 에이전트와 대화하는 걸 볼 수 있게", "나중엔 중고거래 말고도 다른 걸로 확장하고 싶어서", "권한 탭은 있어야 할 듯, 한 개 더 탭을 만드는 게 맞아".

## 1. 정한 것
| 번호 | 정한 것 | 누가 |
| --- | --- | --- |
| 1 | 메뉴바 다섯 칸: **대화 · 심부름 · 용이끼리 · 권한 · 나**. 권한 탭은 그대로 둔다 | 호재 결정 |
| 2 | 탭 이름 "용이끼리" (템플릿 이름이 아니다). 중고 말고 다른 템플릿이 늘어도 같은 탭, 같은 화면 | 호재 방향 + Claude 제안 |
| 3 | 목록: 진행 중 / 끝남. 진행 중은 "내 확인이 필요해요" 묶음을 맨 위, 그다음 "이야기 중" | Claude 제안 |
| 4 | 이야기 화면은 쌓이는 화면 `peer/[threadId]` (메뉴바 없음). 요약 칸 + 실시간 말 + "꽃용이에게 말하기". 사람은 상대 용이에게 직접 말하지 않는다 (peer.md 그대로) | Claude 제안 |
| 5 | 요약 칸은 템플릿에 묶이지 않는다: 제목, 종류 꼬리표, 서버가 주는 `{label, value}` 줄, 자물쇠 글. 새 템플릿은 화면을 새로 그리지 않는다 | Claude 제안 |
| 6 | 돈은 이 탭에서 움직이지 않는다. 내 확인이 필요하면 "확인하러 가기"로 대화의 확인 카드(DealSeller, DealBuyer)에 간다. 숨기는 값(최저가, 최고가)의 숫자는 요약 칸에도 없다 (자물쇠 글만) | Claude 제안 (peer.md 규칙 7, CLAUDE.md 규칙 3) |
| 7 | 대화 안 용이끼리 진행 카드는 짧게: 마지막 말 하나 + "이야기 보기". PeerTalk 보드(2026-11-30b)의 말 여섯 줄 카드를 바꾼다 | Claude 제안 |
| 8 | 메뉴바 점: 내 확인 필요가 하나라도 있으면 용이끼리 칸 오른쪽 위 꽃색 점 12 (흰 테두리 2, 켜진 칸이면 검정 테두리) | Claude 제안 |
| 9 | 나 탭 "중고 거래"(MyMarket)는 그대로 둔다: 내 매물과 구하기 관리. 용이끼리 탭은 이야기 보기 | Claude 제안 |

## 2. decisions.md 문안 (Y-36, 이미 넣었다)
> ## Y-36 용이끼리 이야기는 메뉴바 다섯째 자리 "용이끼리" 탭에서 모아 본다 (2026-12-08, 호재 결정 + Claude 제안)
> - 메뉴바: 대화, 심부름, 용이끼리, 권한, 나. 권한 탭은 둔다. 탭과 이야기 화면은 템플릿에 묶이지 않는다 (요약 칸 줄은 서버가 정한다). 돈은 이 탭에서 움직이지 않는다 (확인은 대화의 확인 카드).
> - 이유: 다른 에이전트와 나누는 이야기를 계속 볼 수 있게 (호재). 중고 말고 다른 템플릿으로 넓힐 때 화면을 다시 만들지 않으려고 (Y-18). 자세히: `wiki/product/peer.md` "용이끼리 탭".

## 3. 탭 밀기 (DR-87) 고칠 곳
- 순서는 메뉴바 순서 그대로: 대화 ↔ 심부름 ↔ 용이끼리 ↔ 권한 ↔ 나. 끝 탭은 대화와 나 그대로.
- 화면 읽기 글 "{탭}, 탭, 5개 중 {n}번째". `motion.md`, `navigation.md`를 "탭 다섯"으로 고쳤다.
- 이야기 화면(`peer/[threadId]`)은 쌓이는 화면이라 탭 밀기가 없다.

## 4. 새 부품 (문서: `docs/wiki/tech/app/ui/peer/`)
PeerThreadRow, PeerSummary, PeerTalkBar. 말 한 줄은 기존 `market/PeerMessage`.

## 5. 기존 부품 고칠 곳 (문서를 덮어쓰지 않았다)
| 부품 | 고칠 것 |
| --- | --- |
| FloatingTabBar | `Tab`에 `'peers'` (순서 chat, errands, peers, perms, me). 칸 사이 6 → 4 (다섯 칸). `badge?: Tab` (칸 안 위 6, 오른쪽 9, 점 12, 꽃색, 테두리 2 흰색, 켜진 칸이면 `ink`). 상태에 "용이끼리 활성", "점 있음" |
| Icon | 새 이름 `peers`: 24 viewBox 선 1.8. `M3 6.5A2.5 2.5 0 0 1 5.5 4h8A2.5 2.5 0 0 1 16 6.5v5a2.5 2.5 0 0 1-2.5 2.5H8l-3.5 3v-3A2.5 2.5 0 0 1 3 11.5z` + `M19 9.5a2 2 0 0 1 2 2v4.5a2 2 0 0 1-2 2v2.5l-3-2.5h-4.5a2 2 0 0 1-2-2` |
| LiveCard | peer 모양: 판 안에 PeerMessage 하나(13/19) + 아래 글자 버튼 "이야기 보기" (14/600, 높이 40, 꺾쇠 16 muted). `footerAction?: { label, onPress }` |
| PeerMessage | 이야기 화면에서는 글 15/22, 안쪽 9 13, 모서리 16 (대화 카드 안은 지금 13/19 그대로). `size?: 'card' \| 'full'` |
| YongiAvatar | 34, 44, 20 크기 (없으면 더함) |
| PromptChip | 쓰는 화면에 PeerEmpty |
| SegmentTabs | 쓰는 화면에 PeerList |

## 6. 계약 제안 (Claude 제안, 개발 레인에서 확정)
- `GET /api/peer/threads?status=live|done&cursor` → `{ threads: PeerThreadView[], nextCursor }`. `PeerThreadView`: `id`, `errandId`, `kind`(template id), `kindLabel`, `role`, `theirs { name, species }`, `title`, `lastMessage { from, text, atMs }`, `status: 'talking' | 'needs_you' | 'done_deal' | 'done_off'`, `updatedAtMs`.
- `GET /api/peer/threads/:id` → `{ thread, summary: { title, photoUrl?, tag, lines: { label, value }[], privateNote? }, messages: { id, from, text, atMs }[] }`. `summary.lines`는 템플릿 모듈이 정한다 (peer.md 템플릿 계약에 `summaryLines` 더함). 숨기는 값은 넣지 않는다 (검사: verify 정적 목록).
- SSE `peer` 사건: `{ threadId, message? , status? }`. 메뉴바 점은 `GET /api/peer/threads?status=live`에 `needs_you`가 있는지 (캐시).
- 지금의 용이끼리 기록(양쪽 심부름 상세)을 그대로 읽는다. 새 저장 없음.

## 7. 화면 문서 고칠 곳
- 새: `docs/wiki/design/screens/peer/` (5개), `chat/main-peer-card.md`.
- `market/peer-talk.md`: 대화 안 카드는 MainPeerCard 모양으로 (말 여섯 줄 → 하나 + 이야기 보기).
- 탭 화면 문서들의 FloatingTabBar 줄은 그대로 읽되 다섯 칸 (`base/FloatingTabBar` 고칠 곳).
- `screens/_index.md` "대화 화면 공통"의 메뉴바 설명.
