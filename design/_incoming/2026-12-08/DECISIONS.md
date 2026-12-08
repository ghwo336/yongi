# 2026-12-08 결정 (DR-79, DR-80, DR-81, DR-82)

보드와 이 문서가 다르면 이 문서가 맞다. 결정 기록: `docs/decisions.md` Y-30 고침, Y-33, Y-34 (위키, git 밖).

## DR-79 노트 부품 (보드: NotePartStates)
- 눌림: NoteListRow, SearchHit, SourceRow, ChatMark, SearchField 모두 **누르는 동안 줄 전체 투명도 0.6**. 모양을 따로 바꾸지 않는다 (DR-30 규칙 그대로). ChatMark 링크가 둘이면 누른 쪽만.
- NoteEdit 저장(TopBar `rightAction`): 비활성 글 `chevron` #A3A9B0 (DR-30 비활성 글색, `switchOff`는 쓰지 않는다). 저장 중 글 0.7 + 옆에 PulseDots(ink, 점 3).
- TextField `grow` 초점 아님: 테두리 1 `line`, 흰 바탕, 그림자 없음. 초점은 1.5 ink + `shadow.input`.
- NoteBody 링크: RN 기본 밑줄(`textDecorationLine: underline`). 띄움 간격 3은 두지 않는다. 없어진 문서는 회색(`chevron`) 600, 밑줄 없음, 누름 없음.
- NoteBody 목록 들여쓰기 0 (보드가 맞다. 부품 문서의 15는 고쳤다).
- StackedRow `note`: 부품 값(사이 4, 안쪽 14) 그대로 둔다. ConnectionSheet 보드의 3, 12 차이는 대조 허용.

## DR-80 연결과 웹 부품 (보드: ConnectPartStates)
- **SiteRow (새 부품, web)**: 본 것은 회색 바탕 + 꽃색 체크 원 16 + "{주소} 봤어요", 보는 중은 점선 테두리 + 점 셋 + 회색 글. 치수는 CheckRow와 같다 (안쪽 9/12, 모서리 12, 글 13/18). 문서: `docs/wiki/tech/app/ui/web/SiteRow.md`.
- WriteCard 지남: 카드 0.5, 버튼 자리에 시계 14 + "시간이 지나 보내지 않았어요" (일정은 "만들지 않았어요").
- WriteCard 보내는 중: "보내기"만 진행 중, **"고칠래"는 비활성** (대화 카드 공통: 누른 버튼 하나만 busy, 다른 버튼 비활성).
- ServiceHeader 만료: 체크 자리에 `alert` 13 danger + "만료" 600 danger.
- WebHelpBar "이 화면에서 읽을 글이 없어요.": 띠 맨 위, 할 일 위 회색 13. 버튼은 그대로.
- WebTopBar 용이 24 (부품 문서의 22는 고쳤다).
- Icon 크기 15, 24를 `size.icon` 토큰에 더했다.

## DR-81 계약에서 나온 모양
- **받는 사람 (보드: WriteRecipients)**: "김팀장 외 3명"처럼 줄이지 않는다. 회색 14 "받는 사람 {n}명" 아래, 테두리 상자 안에 줄마다 이름 14/600 + 주소 12 muted. 사용자가 **이 대화에서 이름이나 주소로 말하지 않은 사람**은 오른쪽 빨강 12/600 "내가 말하지 않은 주소". 하나라도 있으면 본문 아래 빨강 줄 "내가 말하지 않은 주소가 있어요. 받는 사람이 맞는지 확인해 주세요." 받는 사람 10명까지 (넘으면 `propose_write` 거절). 이름이 맞아도 주소가 바뀔 수 있어서 주소는 늘 보인다.
- **결과 모름 (보드: WriteUnknown)**: 버튼 자리 위 시계 15 + "보냈는지 확인하지 못했어요. Gmail 보낸편지함에서 확인해 주세요.", 버튼 "Gmail 열기"(앱 밖), "알겠어". **다시 보내기 없음** (Gmail은 중복 막는 키가 없다, 미확인). 용이 말 "Gmail이 답을 늦게 줘서 보냈는지 모르겠어용. 같은 메일이 두 번 가지 않게 다시 보내지는 않을게용." 중복 막는 키가 있는 서비스(캘린더)는 같은 `writeId`로 "다시 만들기".
- **오래된 기억: 1차에서 뺀다.** 볼 자리를 그리지 않았다. 1차는 요약 300자 상한, 고쳐 쓰기, 묶음 나누기로 다룬다. `notes.stale` 작업과 `archived_at`은 2차.

## DR-82 화면 점검 2차 (보드: AuditFixes, CancelLate)
- VerifyWait 아이콘: 새 이름 **`smartphone`**. path `rect x=6.5 y=2.5 width=11 height=19 rx=3` + `M10.5 18.5h3` (24 viewBox, 선 1.8). `phone`(수화기)은 전화 심부름에만.
- **시트 아래 여백**: 마지막 버튼 아래부터 화면 끝까지 = 안전 영역 하나 (홈 표시줄 기기 34). Sheet 부품이 한 번만 둔다: formSheet `fitToContents`가 이미 더하면 부품 쪽은 0, 아니면 `insets.bottom`. 안전 영역 0인 기기는 16. 시뮬레이터의 75는 두 번 더한 것. Android도 같은 규칙.
- 시트 안 실패 "다시 시도": **굵은 글 14/600 ink, 밑줄 없음**. MoreStates 보드의 밑줄은 브라우저 `a` 기본값이 잘못 들어간 것.
- **취소 시트 글 정본은 2026-11-30 Cancel 보드**: 용이 줄 "정말 취소할까용?", 제목 "예약을 취소할까요?", 줄 "돌려받는 돈", "돌아오는 곳", "언제", 버튼 "취소하기", "그대로 둘래". "취소하면 돈이 돌아와요", "받는 곳"은 쓰지 않는다 (서버 `cancel/prepare` 카드 글을 이 글로).
- 늦은 취소(CancelLate) 보조 버튼 "안 할래요" → **"그대로 둘래"**. 확인 시트의 보조 버튼은 모두 "그대로 둘래"다 (Cancel, ServiceDisconnect, MemoryClear, CancelLate).

## DR-83 넘김 반영에서 남은 것 (2026-12-08 오후, 보드: WriteRecipients, ConnectPartStates, NotePartStates 고침)
- **받는 사람 줄**: 앱 모양을 정본으로 한다. 위 줄 = 이름(왼쪽, 14/600) + "내가 말하지 않은 주소"(오른쪽, 12/600 danger), 아래 줄 = 주소 전체 폭 (12/17 muted), 말줄임 없이 줄바꿈. 주소가 길어도 다 보여야 한다는 DR-81 뜻에 맞다. WriteRecipients 보드를 이 모양으로 다시 그렸다 (긴 주소 예시 포함).
- **카드 폭**: 310 (대화 카드 공통 폭, 부품 값). 보드의 330은 잘못 그린 것. WriteRecipients 보드를 310으로 고쳤다.
- **보내는 중 "고칠래" 비활성**: 공용 PillButton 비활성 그대로 (surface 바탕, 글 `chevron`, 테두리 1 `line`). 부품을 따로 두지 않는다. ConnectPartStates 보드를 테두리 있는 모양으로 고쳤다.
- **저장 중 점**: PulseDots 4 원, tone `ink`. 보드의 3px 사각은 잘못 그린 것. NotePartStates 보드를 4로 고쳤다.
- **시트 아래 34**: 시트 자기 바닥 기준으로 읽는다. 시뮬레이터 33은 맞는 값 (1 차이 허용). iOS가 시트를 화면 끝에서 약 5 띄우는 것은 OS 몫이라 맞추지 않는다.
- **Grant "안 할래요"**: 그대로 둔다. "그대로 둘래"는 되돌릴 수 없는 일을 묻는 확인 시트(Cancel, CancelLate, ServiceDisconnect, MemoryClear)의 보조 버튼이다. Grant는 승인을 하지 않는 선택이라 "안 할래요"가 맞다 (MoreStates 보드, DR-40).
- **부품 문서 복구 (Sheet, PulseDots)**: 디자인 쪽에도 사본이 없어 2026-12-07, 2026-12-07b, 2026-12-08 결정 기록과 지금 코드로 빠진 줄을 채웠다 (`docs/wiki/tech/app/ui/base/Sheet.md`, `PulseDots.md`). 문서가 없던 `base/SheetState`도 문서를 만들었다 (`SheetState.md`).
- **하네스에 더할 스토리**: PulseDots "8×3 회색"(시트 안 불러오는 중), "6×3 회색"(사진 칸 올리는 중). SheetState "불러오는 중" (지금 `Fail`, `FailOffline`만). Sheet "안이 불러오는 중", "안이 실패".
- 시트 안 점 색: MoreStates 보드의 #A3A9B0 7은 PulseDots 8 `muted`(#5D6660)로 맞춘다. 회색 기다림 점은 한 색.

## 기획으로 정한 것
- **가지 이름 (Y-30 고침)**: 나, 취향, 사람, 장소, 반복 일정, 자주 시키는 것 (id `me`, `taste`, `people`, `places`, `routine`, `errands`). Y-30의 "일정 패턴, 심부름 기록"을 이 이름으로 고쳤다 (날짜, 이유, Claude 제안).
- 노트 깊이 "4단" = 경로 조각 4개까지, 문서 포함 (`people/family/mom`은 3). 계약 GAPS 6.
- **새 도구 허용 목록 (Y-33)**: `note_open`, `note_search`, `web_search`(읽기), `propose_write`, `propose_web_login`(카드만). 노트 쓰기, 쓰기 직접 실행, URL 가져오기, MCP 도구는 없다.
- **로그인 돕기 주소 제한 (Y-33)**: `propose_web_login`이 필요하다 (사이트를 사용자가 말하지 않았을 때 카드를 여는 길). 여는 주소는 **https + 로그인 돕기 허용 목록 호스트만**. 사용자가 말한 호스트, 샌드박스가 본 호스트라도 목록 밖이면 열지 않고 앱 밖 브라우저 링크만 (보여 주기 없음). 가짜 로그인 페이지가 "꽃용이가 돕는 중" 틀 안에 뜨는 길을 막는다. 그래서 "사이트가 막음" 카드의 "직접 열기"는 목록 안 사이트에만, 목록 밖이면 "브라우저로 열기". 처음 목록은 Q-94.
- **쓰기 확인 토큰 (Y-34)**: 대상을 `errandId`에서 "대상 id + action"으로 넓혀 `writeId`(action `write`)에 쓴다. 만료 10분. `payloadHash`로 묶는다.
- **캘린더 쓰기 충돌**: `docs/wiki/tech/connectors/google-calendar.md`(1차 읽기 전용, 쓰기 2차)가 지금 맞다. Q-87 답이 "캘린더 쓰기 먼저"면 그 문서 범위를 `calendar.events`로 넓히고 "권한 더 주기" 카드로 다시 동의받는다. Q-87에 메모를 달았다.
- **출처 줄 "{n}곳"**: 사이트(호스트) 수. 같은 사이트의 여러 페이지는 한 곳. 출처 시트는 페이지마다 줄. (표현은 Q-91로 남음)

## 계약 문서에 반영할 것 (개발 쪽)
- `tech/server/modules/notes.md`: `notes.stale`, `archived_at`을 2차로. 깊이 정의(경로 조각 4개, 문서 포함).
- `tech/server/modules/web.md`: 로그인 돕기 열 주소를 "https + 허용 목록"만으로 (사용자 말, 샌드박스가 본 호스트 길을 뺀다). `propose_web_login` 도구 입력과 거절. 목록 밖 막힘 카드 버튼 "브라우저로 열기".
- `tech/connectors/tool-grades.md`: `write_card`에 `recipients: { name, address, said }[]`, `warning?`. `write_result`에 `unknown` 상태. 받는 사람 10명 상한. Y-33, Y-34 번호.
- `safety/consent.md` 만료 표: 쓰기 10분 (Q-93 답 뒤).
- `agent-runtime.md`와 verify R3 목록: Y-33 (Q-92 답 뒤).

## 호재 님께 물을 것 (open-questions)
| 번호 | 질문 | 제안 |
| --- | --- | --- |
| Q-92 | Y-33 도구 허용 목록, `propose_web_login`을 1차에 둘지 | 둔다 (카드만, 허용 목록 주소만) |
| Q-93 | Y-34 쓰기 토큰을 심부름 밖에도, 만료 10분 | 그렇게 |
| Q-94 | 로그인 돕기 허용 목록의 처음 사이트 | 실제로 쓸 2~3곳부터 (https만) |
| Q-84 ~ Q-91 | 지난 넘김의 질문 그대로 (Q-87에 캘린더 충돌 메모, Q-91에 "곳 = 사이트 수" 정함) | |
