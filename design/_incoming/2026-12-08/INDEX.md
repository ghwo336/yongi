# 2026-12-08 넘김: 새 기능 부품 보충과 화면 점검 2차 (DR-79 ~ DR-82)

- 보낸 곳: 디자인 세션. 정본은 같은 폴더 `DECISIONS.md`.
- 캔버스 "AI 심부름 앱 시안"의 "보충: 부품과 점검 (DR-79~82)" 페이지에도 있다.
- 새 토큰: `size.icon`에 15, 24 (`design/tokens.json`). `pnpm ui:tokens`를 다시 돌린다.
- 새 부품 하나: web `SiteRow` (`docs/wiki/tech/app/ui/web/SiteRow.md`).
- 개발 순서: 부품 보충부터. 화면 조립은 Q-84 ~ Q-94 답이 온 뒤.

| 보드 | 닫는 DR | 화면, 부품 | 하네스가 보여야 할 상태 |
| --- | --- | --- | --- |
| `NotePartStates.dc.html` (1180 x 1240) | DR-79, DR-83 | NoteListRow, SearchHit, SourceRow, ChatMark, SearchField, TopBar(rightAction), TextField(grow), NoteBody | 누르는 동안 0.6, 저장 비활성과 저장 중, grow 초점 아님, 링크 있음과 없어짐, 목록 들여쓰기 0 |
| `ConnectPartStates.dc.html` (1180 x 920) | DR-80, DR-83 | SiteRow(새), WriteCard, ServiceHeader, WebHelpBar, Icon | SiteRow 본 것과 보는 중, WriteCard 지남과 보내는 중, ServiceHeader 만료, 읽을 글 없음, 아이콘 크기 |
| `WriteRecipients.dc.html` | DR-81, DR-83 | `chat/write-confirm.md` | 받는 사람 다 보이기 (이름과 꼬리표 위, 주소 아래 줄바꿈), 내가 말하지 않은 주소, 확인 한 줄, 카드 폭 310 |
| `WriteUnknown.dc.html` | DR-81 | `chat/write-confirm.md` | 결과 모름 (다시 보내기 없음) |
| `AuditFixes.dc.html` (1180 x 820) | DR-82 | `onboarding/verify.md`(VerifyWait 아이콘), Sheet, 시트 안 실패, `history/cancel.md`, `history/cancel-late.md` | smartphone 아이콘, 시트 아래 여백, 다시 시도 굵은 글, 취소 시트 글 정본 |
| `CancelLate.dc.html` | DR-82 | `history/cancel-late.md` | 보조 버튼 "그대로 둘래" (2026-12-07 보드에서 글 하나만 고침) |

## 2026-12-08 오후 고침 (DR-83)
- WriteRecipients, ConnectPartStates, NotePartStates 세 보드를 고쳤다. 결정은 DECISIONS.md "DR-83" 절.
- 부품 문서: Sheet, PulseDots 복구 확인, SheetState 새 문서 (`docs/wiki/tech/app/ui/base/`).
