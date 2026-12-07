# 2026-12-07b 넘김: 새 기능 셋 (용이 노트, 연결 카탈로그, 웹 찾기)

- 보낸 곳: 디자인 세션 (기획 확정 + 시안). 닫는 DR: DR-76, DR-77, DR-78.
- 정본: 같은 폴더 `DECISIONS.md`. 보드와 다르면 그 문서가 맞다. 보드의 글은 예시 값이고, 문구 틀은 기획 문서의 "문구" 표 (`docs/wiki/product/memory.md`, `connections.md`, `web.md`).
- 캔버스 "AI 심부름 앱 시안"의 "새 기능: 노트, 연결, 웹 (DR-76~78)" 페이지에도 있다.
- 크기: 390 x 844. 상태 시트 셋만 넓다 (NotesStates 1180 x 720, ConnectCardStates 1180 x 900, WebCardStates 1180 x 1000).
- 새 토큰 (`design/tokens.json`에 더함): `shadow.helpBar` "0 -4 16 rgba(30,35,32,0.08)", `radius.helpBar` 24, `radius.iconBoxLg` 14, `size.iconBoxLg` 48. `pnpm ui:tokens`를 다시 돌린다.
- 새 아이콘 14개: DECISIONS.md 4절.

## 보드

화면 문서는 모두 `docs/wiki/design/screens/` 아래.

### 용이 노트 (DR-76)
| 보드 | 화면 문서 | 라우트 | 하네스가 보여야 할 상태 |
| --- | --- | --- | --- |
| `MeNotes.dc.html` | `me/me.md` (바뀜) | `(tabs)/me` | "용이 노트" 줄: 문서 수, 꺼짐 |
| `NotesHome.dc.html` | `notes/notes-home.md` | `me/notes` | 기본, 요약 없음 |
| `NotesOff.dc.html` | `notes/notes-off.md` | `me/notes` | 기억 꺼짐, 켜는 중 |
| `NotesBranch.dc.html` | `notes/notes-branch.md` | `me/notes/[branchId]` | 기본, 문서 0개 |
| `NoteDoc.dc.html` | `notes/note-doc.md` | `me/notes/doc/[docId]` | 기본, 출처 없음, 출처 많음 |
| `NoteEdit.dc.html` | `notes/note-edit.md` | `me/notes/doc/[docId]/edit` | 고치는 중, 저장 중, 저장 실패, 다른 곳에서 바뀜 |
| `NotesSearch.dc.html` | `notes/notes-search.md` | `me/notes/search` | 결과 있음, 찾는 중 |
| `NotesEmpty.dc.html` | `notes/notes-empty.md` | `me/notes` | 비었음 |
| `NotesStates.dc.html` | `notes/notes-states.md` | (노트 화면 공통) | 불러오는 중, 실패, 찾은 것 없음 |
| `MemorySettings.dc.html` | `notes/memory-settings.md` | `me/notes/settings` | 켜짐, 꺼짐, 바꾸는 중 |
| `MemoryClear.dc.html` | `notes/memory-clear.md` | `me/notes/clear` | 모두 지우기, 문서 하나 지우기, 지우는 중 |
| `RememberAsk.dc.html` | `chat/remember-ask.md` | 대화 안 카드 | 묻는 중, 기억함, 안 적음 |
| `NoteInChat.dc.html` | `chat/note-in-chat.md` | 대화 안 표시 | 적었어요, 봤어요 하나, 둘, 셋 이상 |

### 연결 카탈로그와 도구 등급 (DR-77)
| 보드 | 화면 문서 | 라우트 | 하네스가 보여야 할 상태 |
| --- | --- | --- | --- |
| `ServicesCatalog.dc.html` | `more-errands/services.md` (바뀜) | `me/services` | 연결됨, 안 됨, 만료, 등급 글 넷 |
| `ConnectionSheet.dc.html` | `more-errands/connection-sheet.md` | `me/services/[serviceId]` | 읽기와 쓰기, 읽기만, 결제 서비스, 만료 |
| `WriteConfirm.dc.html` | `chat/write-confirm.md` | 대화 안 카드 | 묻는 중, 보내는 중, 일정 만들기 |
| `ConnectNeeded.dc.html` | `chat/connect-needed.md` | 대화 안 카드 | 필요, 연결 중 |
| `ConnectCardStates.dc.html` | `chat/connect-card-states.md` | 대화 안 카드 | 만료, 권한 부족, 장애, 연결함, 보냄, 쓰기 실패 |

### 웹 찾기와 폰 안 로그인 돕기 (DR-78)
| 보드 | 화면 문서 | 라우트 | 하네스가 보여야 할 상태 |
| --- | --- | --- | --- |
| `WebSearching.dc.html` | `chat/web-searching.md` | 대화 안 진행 카드 | 찾는 중, 멈추는 중 |
| `WebResult.dc.html` | `chat/web-result.md` | 대화 안 표시 | 출처 하나, 여럿 |
| `WebSources.dc.html` | `chat/web-sources.md` | `chat/web-sources` | 기본 |
| `WebLogin.dc.html` | `more-errands/web-login.md` | `web/[taskId]` | 로그인 전, 보내는 중, 읽을 글 없음 |
| `WebLoginShared.dc.html` | `more-errands/web-login-shared.md` | `web/[taskId]` | 보낸 뒤 |
| `WebCardStates.dc.html` | `chat/web-card-states.md` | 대화 안 카드 | 로그인 열기, 막힘, 시간 초과, 로그인 안 됨, 사용자가 멈춤, 못 찾음 |

## 새 부품과 바뀐 부품
- 새 (13): base `SearchField`, chat `ChatMark`, errand `WriteCard`, perms `ServiceLine`, `ServiceHeader`, notes `NoteSummary`, `NoteListRow`, `NoteBody`, `SearchHit`, web `WebTopBar`, `WebHelpBar`, `SourceRow`. 문서: `docs/wiki/tech/app/ui/<영역>/<부품>.md`.
- 바뀜 (props 더함): `TopBar` (`leftAction`, `rightAction`), `TextField` (`grow`), `StackedRow` (`note`), `LiveCard` (state `searching`, `stopped`, `action`), `ServiceRow` (`access`, `state`, `expiredLabel`, `reconnectLabel`), `Icon` (이름 14개).
- 그대로 다시 씀: `ConfirmCard` (기억해 둘까요, 연결 필요, 오류 카드), `YongiNotice` (노트 비었을 때), `SwitchRow`, `MenuRow`, `Sheet`, `KvRow`, `BlockButton`, `TextButton`, `CheckRow`.

## 만들기 전에
- 서버 계약은 아직 없다. 화면 문서 "데이터"의 계약 제안은 레인 시작 때 확정한다 (notes, connectors, web 모듈 문서).
- 에이전트 도구 허용 목록(Y-24)에 새 도구를 등급과 함께 올린다: `note_open`, `note_search` (읽기), `web_search` (읽기), `propose_write` (확인 카드 띄우기). 노트 쓰기 도구는 모델에게 없다.
- 보류 그대로: DR-64(중고 연습 상대), 여러 캘린더 고르기는 그리지 않았다.
