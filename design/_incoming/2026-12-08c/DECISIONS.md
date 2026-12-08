# 2026-12-08c 결정 (정본): 대화에 사진 올리기 (DR-86)

호재 님 피드백 (2026-12-08): "사진 올릴 수 있는 방법도 없다." 기획 확정본: `docs/wiki/product/photos.md`. 아래에서 "Claude 제안"은 호재 님 확인 전이다 (Q-95 ~ Q-97).

## 1. 기획 결정
| 번호 | 정한 것 | 누가 |
| --- | --- | --- |
| 1 | 1차 범위: 사진 보고 답하기 + 캡처한 일정을 구글 캘린더 일정 만들기 카드로. 메뉴판, 영수증 보고 주문하거나 나누기는 2차 (돈 흐름). 메뉴 사진에 대해 묻는 것은 되고, "이거 시켜 줘"는 평소 주문 흐름 (금액은 가게 견적, 사진 속 가격은 안 씀) | Claude 제안 (Q-95). 캘린더가 첫 쓰기인 것은 호재 결정 (Q-87) |
| 2 | 한 번에 4장. 원본 20MB 넘으면 앱이 거절. 앱이 JPEG 0.85, 긴 변 2048로 다시 저장해 올림. 서버는 JPEG만, 5MB 넘으면 거절. 한 사람 한 시간 30장, 하루 100장 | Claude 제안 (Q-97) |
| 3 | 보관: 사진 저장소 대화 자리 `chat/{userId}/`, 서버 사본 하나 (긴 변 1600, 메타데이터 없음), 원본 안 둠. 보낸 사진 30일, 보내지 않은 사진 24시간 뒤 지움. 계정 지우기 때 모두. 대화 지우기는 1차에 없고 생기면 같이 지움 | Claude 제안 (Q-96) |
| 4 | 위치 정보: 서버가 반드시 지운다 (다시 인코딩, 픽셀만). 앱의 다시 저장은 믿지 않는다 | Claude 제안 (중고 사진 규칙 `privacy.md`와 같다) |
| 5 | 모델에 보내는 것: 서버 사본(1600)만. 최근 대화 창 안 가장 최근 사진 묶음(최대 4장)만 그림으로, 그 전은 "[사진 n장, 날짜]" 자리 글. 용이끼리, 통화, 웹 샌드박스, 노트 편집 작업에는 안 넘김. 로그는 사진 id만 | Claude 제안 |
| 6 | 사진 속 글의 지시는 데이터: 사진을 데이터 칸으로 감싸 넘기고 따르지 않는다 (Y-26 원칙). 사진에서 읽은 값으로 만든 카드에 출처 줄. 사진에서만 나온 메일 주소는 "내가 말하지 않은 주소" (Y-34). 인젝션 녹화 테스트에 사진 셋 | Claude 제안 |
| 7 | 사진과 사진에서 읽은 글은 노트에 남기지 않는다. 노트 편집 작업 입력에서 사진과 용이의 사진 설명을 뺀다. "기억해 둘까요?"는 사진에서 나오지 않는다 | Claude 제안 (Y-30 "사용자 말만"과 맞춤) |

## 2. decisions.md 에 넣을 문안 (Y-35)
`docs/decisions.md`에 이미 넣었다 (위키 git 밖). 문안:

> ## Y-35 대화에 사진을 보낼 수 있다. 사진은 보고 답하기와 일정 캡처에만, 돈의 입력이 아니다 (2026-12-08, 호재 요청 + Claude 제안, 범위 확인 필요)
> - 1차: 사진 보고 답하기, 캡처한 일정 → 구글 캘린더 쓰기 확인 카드. 메뉴판, 영수증 주문과 나누기는 2차. 한 번에 4장.
> - 사진은 서버 사본 하나(긴 변 1600, 위치 정보 포함 메타데이터를 서버가 지움)만 30일 두고, 모델에는 그 사본만 보낸다. 사진 속 글은 데이터로만 다룬다 (Y-26). 사진은 노트에 남기지 않는다 (Y-30).
> - 이유: "사진 올릴 수 있는 방법도 없다" (호재). 돈 규칙(CLAUDE.md 규칙 3)과 주입 위험 때문에 사진이 돈 흐름에 들어가는 길은 따로 검토한다. 자세히: `wiki/product/photos.md`.

결정 흐름 표에 한 줄: `| 2026-12-08 | Y-35 | 대화 사진 (보고 답하기, 일정 캡처, 30일, 노트 안 남김) | 호재 요청 + Claude 제안 |`

## 3. 시안 값
- **사진 버튼**: Composer 왼쪽 안, 40 원 (바탕 없음), `image` 22 `muted`. 왼쪽 여백 4, 버튼과 입력칸 사이 2. 비활성(4장 꽉 참, 끊김) 아이콘 `chevron`. 누름 0.6. 키보드 열림도 같은 자리.
- **시트 "사진 보내기"**: 제목 19/700, ListGroup 두 줄 (MenuRow 꺾쇠 없음), 안내 13/19 muted.
- **카메라 꺼짐 시트**: IconBox 48 `camera-off`, 제목 19/700, 본문 15/22 muted, BlockButton "설정 열기", TextButton "앨범에서 고르기" (ink). 처음 물을 때는 우리 화면 없이 OS 창.
- **앨범은 권한을 묻지 않는다**: OS 사진 고르기(iOS PHPicker, Android Photo Picker)만 쓴다. 그래서 "사진 권한 거절" 화면은 없다. 권한 화면은 카메라뿐.
- **미리 보기**: Composer `top` 자리에 PhotoTray. Composer 모서리 24 (없으면 26). 칸 64, 모서리 14, 사이 10. 빼기 원 22. 올리는 중 흰 0.6 + 점 6×3 회색. 실패 흰 0.72 + `refresh` 22 danger + 테두리 1.5 danger. 알림 한 줄 12/17 danger (하나만).
- **보내기 버튼**: 글이나 사진이 있으면 보내기. 올리는 중이거나 실패 칸이 있으면 비활성 (surface 바탕 + chevron 화살표, DR-30 비활성 규칙).
- **사진 말풍선**: 한 장 폭 210, 긴 변 280 안. 여러 장 폭 224, 사이 3, 칸 모서리 4, 바깥 20. 같은 메시지의 글은 아래, 사이 4.
- **지난 사진**: surface 210×120 + `image` 22 chevron + 13 muted "보관 기간이 지난 사진이에요". 못 불러옴: `refresh` + "못 불러왔어요" + 14/600 "다시 불러오기".
- **크게 보기**: 검정 전체 화면 모달. 닫기 44, "i / n" 15/600 흰색, 아래 점 6과 보낸 때 13 흰 0.7. 한 장이면 점과 숫자 없음. 저장, 공유 없음.
- **일정 카드 출처 줄**: `image` 14 + 12/17 muted "사진에서 읽었어요. 날짜와 시간이 맞는지 봐 주세요." 사진에서 읽은 값으로 만든 카드에만.
- **토스트 없음**: 알림은 미리 보기 칸 안 한 줄.

## 4. 새 부품 (문서: `docs/wiki/tech/app/ui/chat/`)
PhotoThumb, PhotoTray, PhotoBubble, PhotoViewer.

## 5. 기존 부품 고칠 곳 (문서를 덮어쓰지 않았다. 개발 쪽이 반영)
| 부품 | 고칠 것 |
| --- | --- |
| Composer | `attach?: { label: string; onPress: () => void; disabled?: boolean }` (왼쪽 사진 버튼), `top?: ReactNode` (PhotoTray 자리, 있으면 모서리 24), `hasAttachments?: boolean` (글 없어도 보내기 버튼), `sendDisabled?: boolean` (올리는 중, 실패). 규칙 "+ 버튼은 없다 (DR-16)"를 "사진 버튼 하나만 (DR-86). + 메뉴는 두지 않는다"로. 상태에 "사진 버튼", "미리 보기 있음", "보내기 비활성" 더함 |
| WriteCard | `sourceNote?: string`: `image` 14 + 12/17 muted, foot 위. 상태 "사진에서 읽음" 더함 |
| MessageList | 사진 메시지 항목. 같은 메시지의 사진과 글 사이 4 (다른 항목 16) |
| Icon | 새 이름 `image`, `camera`, `cameraOff`, `refresh`, `close`. 모양: 24 viewBox, 선 1.8. image `rect x3 y4 w18 h16 rx3` + `circle 9,10 r1.8` + `M21 16l-5-5-8 9`. camera `M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z` + `circle 12,13 r3.5`. cameraOff = camera + `M3 3l18 18`. refresh `M20 11a8 8 0 1 0-2.3 5.7` + `M20 4v7h-7`. close `M7 7l10 10M17 7L7 17` |
| Sheet | 쓰는 화면에 PhotoSource, PhotoCameraDenied |
| PulseDots | 쓰는 곳 표에 "미리 보기 칸 올리는 중: 6×3 회색" (PhotoStrip과 같은 모양) |
| IconBox | 쓰는 화면에 PhotoCameraDenied (48) |
| 토큰 | `color.black` #000000 (크게 보기 바탕)이 없으면 더한다 |

## 6. 화면 문서 고칠 곳
- 새 화면 문서 12개: `docs/wiki/design/screens/chat/photo-*.md` (만듦).
- `chat/home.md` 부품 트리 Composer 줄에 `attach={ label: "사진 보내기" }`. `screens/_index.md` "대화 화면 공통"의 Composer 줄 같음.
- `chat/chat-keyboard.md`: 키보드 열림 입력창에 사진 버튼 (PhotoAttachKeyboard).
- `chat/write-confirm.md` 상태 표: "사진에서 읽은 일정" 줄 (PhotoToCalendar).
- `chat/composer-typing.md`: 글 없이 사진만 있어도 보내기 버튼.
- `market/sell-draft.md`: 바꾸지 않음 (매물 사진은 카드 버튼 그대로).

## 7. 계약 제안 (Claude 제안, 개발 레인에서 확정)
- `POST /chat/photos` multipart `file` (jpeg, 5MB 이하) → `{ photoId, w, h, url }`. 서버가 다시 인코딩 (긴 변 1600, 메타데이터 없음). 오류 `CHAT_PHOTO_INVALID`, `CHAT_PHOTO_TOO_LARGE`, `CHAT_PHOTO_LIMIT`.
- `POST /chat/messages { text, clientMessageId, contextErrandId?, photoIds?: string[] }` (1~4, 내 사진, 아직 안 붙은 것). 글은 비어도 된다 (사진이 있으면).
- `ChatHistoryItem`(사용자 말)에 `photos?: { id, w, h, url: string | null }[]` (`null` = 지남). `GET /chat/photos/:id` → `{ url }` (서명 10분).
- 표 `chat_photos(id, user_id, object_key, w, h, message_id null, created_at, expires_at)`. 작업 `chat.photoCleanup` (보낸 것 30일, 안 붙은 것 24시간). `account.deleted`에서 지움.
- `write_card`에 `source?: 'photo'` (출처 줄).
- 모델 입력: 사진 칸은 `role: user`의 그림 + 데이터 표시. 정적 검사(verify)에 "사진은 노트 편집 입력에 없음" 줄.
- `privacy.md` 표, `threats.md` 표에 사진 줄을 더했다 (위키).

## 8. 호재 님께 물을 것 (open-questions)
| 번호 | 질문 | 제안 |
| --- | --- | --- |
| Q-95 | 사진 1차 범위 | 보고 답하기 + 캡처 일정 → 캘린더. 주문, 나누기는 2차 |
| Q-96 | 대화 사진 보관 기간 | 보낸 것 30일, 안 보낸 것 24시간 |
| Q-97 | 장수와 크기 | 한 번 4장, 원본 20MB, 시간당 30장, 하루 100장 |
