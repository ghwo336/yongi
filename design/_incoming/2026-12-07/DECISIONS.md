---
node: leaf
parent: ../../wiki/log/design-requests.md
children: []
---

# 2026-12-07 리드 세션: 남은 DR 일괄 결정

디자인 세션이 열린 DR을 한 번에 닫는다. 시안(보드)은 이 폴더(`design/_incoming/2026-12-07/`)에, 토큰은 `design/tokens.json`에 이미 반영했다. 부품·화면 문서 수정과 서버 글 반영은 개발 에이전트가 이 문서대로 한다. 보드 글·값이 문서와 다르면 **이 문서가 정본**이다.

예시 값(가게 이름, 금액, 시각)은 실제 값이 아니다. 용이 말은 "~용", 시스템 말은 "~요"(버튼은 동사), 숫자·사실은 서버 문장 그대로. 이모지·슬롭 금지(`../../wiki/design/copy.md`).

---

## 1. 새 시안 (이 폴더에 넘김)

| 보드 | DR | 무엇 |
| --- | --- | --- |
| `ChatKeyboard`, `ChatKeyboardEmpty` | DR-34, DR-62 | 키보드 올라왔을 때 대화 화면. 입력창이 키보드 바로 위에 도킹, 마지막 말풍선이 입력창에 붙음(바닥 정렬, 빈 공간 없음), 글 있으면 마이크→보내기, 입력창 위 24 흰 페이드. 빈 입력창 버전은 마이크 유지. |
| `AskCard` | DR-38 | 심부름 전 선택지 질문 카드. 용이 말풍선 + 선택지 줄(이름·부제·오른쪽 화살표). 누르면 그 선택을 글로 보냄(`send`). errandId 없음. |
| `Checking` | DR-43 | 승인 뒤 서명 화면을 떠났을 때. 카드 "확인하는 중" 꼬리표 + PulseDots "결제 결과를 기다리고 있어요". 다른 줄 더하지 않음. |
| `OfflineLiveCard` | DR-50, DR-51 | 버튼 있는 진행 카드(통화·중고 거래)가 끊겼을 때. 카드를 멈춤 카드로 바꾸지 않고 그대로 두고 버튼만 비활성(surface 바탕, chevron 글자색). "멈춤" 꼬리표 + 끊김 줄. 중고는 "값은 마루 체인에 안전하게 묶여 있어요". |
| `CancelLate` | DR-41 | 환불 기한 지난 취소 시트. 대화 위에 뜸. "지금 취소하면 / 취소 기한이 지나서 보증금 20,000원은 돌려받지 못해요", 못 돌려받는 돈 줄, 주 버튼 "그래도 취소" + 글자 버튼 "안 할래요". |
| `StoreConfirmed` | DR-41 | 가게가 확인한 뒤 진행 카드. "예약 됨"(good) 꼬리표 + 보증금·취소 기한 줄. |
| `RenameYongi` | DR-65 | 용이 이름 바꾸기 화면. 뒤로 틀 + 용이 + 이름 칸(현재 이름) + 안내 "2~12자. 중고 거래에서 상대 용이에게도 이 이름이 보여요." + 주 버튼 "저장". Me "용이 바꾸기" 안에 "이름 바꾸기" 줄로 들어감. |
| `MoreStates` | DR-40, DR-42, DR-60 | 작은 부품 상태 참조 시트: FaceRating 누른 뒤/누르는 동안, StarRating 채운 별, PhotoStrip 올리는 중/실패, ShareToggle 체크 칸, Grant 서명 취소 줄, 시트 안 불러오기/실패, 알림 꺼짐 배너. |
| `DetailRefund` | DR-49 | 환불된 심부름 상세. 영수증 줄 두 개: "결제 영수증"(`receipt`) → "환불 영수증"(`refundReceipt`) 순서. `refundReceipt`만 있으면 "환불 영수증" 줄만. 돌려받음 금액은 good 색. |
| `ReserveDetail`, `TrainDetail`, `OrderDetail` | DR-63 | (재검토·개선) 후보 줄을 누르면 세부 시트가 대화 위로 뜨고, 그 안에서 바로 고른다(열차 등급·식당 시간대 라디오, 주문 옵션 체크). 줄 옆 세부 버튼은 두지 않음. |

캔버스(`AI 심부름 앱 시안`): g02 대화에 키보드·질문·확인·끊김·확정 보드, gB에 세부 시트, 상태 참조는 추가 페이지에 둔다.

---

## 2. 카피 결정

### DR-33 심부름 꼬리표(ErrandRow statusTag)
`ErrandView.statusTag`는 상위 상태 하나당 하나. 진행 하위(서명 기다림, 가는 중, 밖에서 기다림)는 꼬리표가 아니라 LiveCard 줄(`note`)에 쓴다.

| 상태(서버) | 탭 | 꼬리표 | tone |
| --- | --- | --- | --- |
| `planning` | 하는 중 | 준비 중 | muted |
| `awaiting_confirm` | 하는 중 | 확인 기다림 | muted |
| `running` | 하는 중 | 하는 중 | muted |
| `waiting_external` | 하는 중 | 밖에서 기다림 | muted |
| `needs_info` | 하는 중 | 물어볼 게 있음 | muted |
| `done` | 다녀옴 | 다녀옴 | muted |
| `failed` | 못 감 | 못 감 | danger |
| `blocked` | 못 감 | 막혔어요 | danger |
| `cancelled` | 전체 | 취소됨 | muted |

- 환불된 심부름: 상태는 `cancelled`/`done` 그대로, 금액 줄 옆에 보조 꼬리표 "환불됨"(muted). 금액은 취소선 없이 그대로.
- 진행 카드(LiveCard) `note` 글: 서명 기다림 "서명을 기다리고 있어요", 가는 중 "가는 중이에요", 밖에서 기다림 "도착해서 기다리고 있어요", 확인하는 중 "결제 결과를 기다리고 있어요"(DR-43).

### DR-39 결제 흐름에서 보드 없던 글
- **끝나는 날 없는 한도**: 권한 줄·한도 카드 기간 자리에 "계속"을 쓴다(줄을 빼지 않음). 예: 권한 줄 부제 "매주 5만 원 · 계속", Grant/PermEdit 기간 알약에 "계속" 선택지.
- **한도 서명 창 제목**: 서비스 이름 대신 "{서비스}에 쓸 돈 정하기". 예: "주문 서비스에 쓸 돈 정하기".
- **다 팔림(`OFFER_SOLD_OUT`) 막힘 카드**: 제목 없이 용이 말 "방금 다 팔렸어용.", 버튼 "다시 찾기"(주), "그만"(글자). 일반 막힘 카드 대신 이 글.
- **없어진 후보(`OFFER_NOT_FOUND`)**: 용이 말 "이 후보가 사라졌어용. 다시 찾아볼까용?", 버튼 "다시 찾기"(주), "그만"(글자).
- **환불 확인 늦어질 때**: "환불이 조금 늦어지고 있어용. 확인되면 바로 알려줄게용." (`reservation.md` 문장 대신).

### DR-44 중고: 푸시·이야기 줄·구매자 질문·앱 상태 글
**푸시** (제목 / 본문, 흐름 사건별. 코드 작업 이름은 참고):

| 사건 | 받는 쪽 | 제목 | 본문 |
| --- | --- | --- | --- |
| 짝 생김(`market.match`) | 양쪽 | 짝을 찾았어요 | {물건} 거래를 맞춰 보고 있어요. |
| 판매자에게 묻기 | 판매자 | 용이가 물어봐요 | {물건}, 구매자가 {질문}을 물어요. 알려 주면 이어 갈게요. |
| 가격 안 맞음 | 양쪽 | 이번엔 안 맞았어요 | 가격이 맞지 않아 이번 거래는 접었어요. |
| 성사 제안(판매자 확인) | 판매자 | 팔래요? | {물건} {가격}에 거래가 맞았어요. 2시간 안에 정해 주세요. |
| 판매자 확인함(`deal.remind`) | 구매자 | 살래요? | 판매자가 확인했어요. 2시간 안에 결제해 주세요. |
| 확인 시간 지남(`deal.confirmTimeout`) | 양쪽 | 시간이 지났어요 | 정한 시간이 지나 이번 거래는 접었어요. |
| 성사됨 | 양쪽 | 거래가 됐어요 | {날짜} {동네}에서 만나요. |
| 약속 30분 전(`deal.remind`) | 양쪽 | 곧 만나요 | 30분 뒤 {동네}에서 {물건} 거래가 있어요. |
| 약속 시각(`deal.shipBy`) | 양쪽 | 만날 시간이에요 | 건네면 "건넸어", 받으면 "받았어"를 눌러 주세요. |
| 판매자 노쇼 환불(`refundUnshipped`) | 구매자 | 돌려받았어요 | 판매자가 건네지 않아 {금액}을 돌려받았어요. |
| 자동 정산(`deal.release`) | 판매자 | 정산됐어요 | 거래가 끝나 {금액}이 지갑에 들어왔어요. |
| 이의 들어옴 | 판매자 | 이의가 들어왔어요 | 구매자가 이의를 걸었어요. 운영자가 확인할 거예요. |
| 안 열린 결제 환불(`refundUnopened`) | 구매자 | 돌려받았어요 | 열리지 않은 거래의 {금액}을 돌려받았어요. |

**용이끼리 이야기 시스템 줄**(진행 카드 안, 사람 말 아님): "만날 시간을 못 맞췄어요", "값과 약속을 맞췄어요", "기한이 지났어요".
**구매자 용이가 묻는 말**(판매자 용이에게): "{물건} 아직 있나요?", "{조건} 맞나요?", "언제 만날 수 있나요?".
**앱 중고 상태 말**(내 중고 거래 목록): 샀어요 / 팔렸어요 / 올림 / 구하는 중 / 환불됨 / 안 됨. (판매자 쪽은 "팔렸어요", 구매자 쪽은 "샀어요".)
**사진 칸**: 올리는 중 PulseDots(글 없음), 실패 danger 테두리 + 읽기 글 "사진 올리기 실패". 평가 못 보냄: 빈 별로 되돌리기만, 토스트 금지.

### DR-45 끊김·계정·알림 글
- **서비스 끊기 화면 용이 말**(`ServiceView.disconnect`에 `say` 없음): "{서비스} 연결을 끊었어용. 언제든 다시 켤 수 있어용."
- **계정 지우기가 진행 중 심부름에 막힘**(Q-34, `ACCOUNT_HAS_RUNNING_ERRAND`): "아직 끝나지 않은 심부름이 있어요. 끝난 뒤에 지울 수 있어요."
- **알림 설정 안내 줄 용이 이름 꼴**: `{subject}` 자리에 용이 이름을 넣어 "{이름}이 보내는 알림". 예: "꽃용이가 보내는 알림".

### DR-46 접힌 거래가 늦게 열렸을 때(`refundedStuck`)
- 푸시 제목 "돌려받을 거예요", 본문 "거래가 늦게 열려서, 건넬 기한이 지나면 {금액}을 자동으로 돌려드려요."
- 대화 안 안내 한 줄: "거래가 늦게 열렸어용. 기한이 지나면 돈은 자동으로 돌아와용."

---

## 3. 토큰·부품 스펙 결정

### DR-29 토큰 척도: `design/tokens.json` 반영 완료
`space.scale [2,4,6,8,10,12,14,16,18,20,24,34]`, `lineHeight` tight18·sub20·sub2 21·relaxed23·display30 38·display34 44, `opacity {switchOff:0.4, dimYongi:0.55, pressed:0.6, backDisabled:0.4}`, `size.switch [52,32]`·`switchHandle 26`·`menuRow 50`, `elevation {tabBar:3, input:1, card:0, sheet:8}`(Android dp, iOS는 `shadow`). 부품 `*.styles.ts`의 남은 숫자(~210개)를 이 토큰으로 바꾼다.

### DR-30 부품 누름·비활성·진행·초점 모양: 정본: `ComponentStates`, `MoreStates` 보드
- 누름: opacity 0.6(`opacity.pressed`). 비활성 버튼: 바탕 `surface`, 글자 `chevron`, 그림자 없음. TextField 초점: 테두리 1.5 `ink` + `shadow.input`. 오류: 테두리 1.5 `danger`. PulseDots 멈춤(`animate=false`): opacity 0.6. 비활성 뒤로: opacity 0.4(`opacity.backDisabled`).

### DR-31 부품 문서 ↔ 보드 불일치 → 정본
- **RadioRow**: 모서리 14(`radius.field`), 테두리 1.5, 원 테두리 2, 최소 높이 48, 안 고른 원 테두리 `switchOff #C9CDD2`(보드의 `#C9CED4`는 버림). (DR-48과 같음)
- **TextField 여러 줄**: 최소 높이 72, 테두리 없음(보드). 문서의 96은 버림.
- **Sheet 손잡이**: OS formSheet 손잡이에 맡긴다(DR-61). 보드가 그린 40x5는 자리 표시용.
- **YongiAvatar 크기**: DR-47 표 하나로.
- **FactNote 맞춤**: 가운데 맞춤 prop(`align`) 추가(Start 보드).
- **MessageList**: 새 용이 줄 prop 추가(iOS 읽어 주기, DR-37과 같이).
- **TopBar/ChatHeader 위 여백**: 기기 안전 영역(보드 52·54는 안전 영역 없는 기기 기준값).

### DR-32 아이콘·추측값
- `check-circle`를 `IconName`에 추가(Receipt, Main, DealHandoff, SpeciesCard가 씀). SpeciesCard 안 따로 그림 제거.
- IconBox `accent` 톤: 바탕 종 `accentTint`, 아이콘 종 `accent`. PillButton 아이콘 16·간격 6. Panel `padding="lg"` = 16(지금 md와 같음, 유지).

### DR-35 글꼴 굵기 이름·SignWait
- `font.familyByWeight { "400":"IBMPlexSansKR-Regular", "500":"IBMPlexSansKR-Medium", "600":"IBMPlexSansKR-SemiBold", "700":"IBMPlexSansKR-Bold" }` 를 토큰에 두고 Android는 굵기별 글꼴을 불러온다(합성 금지). iOS는 패밀리 하나.
- SignWait: `aria-label`을 받는 `label` prop 추가, 기본 "기다리는 중".

### DR-36 단계 2 부품값: 정본(보드)
- LiveCard 머리 상자 모서리 10. 안쪽 판: 여백 10, 간격 6(Panel `tone=white` 대신 LiveCard 전용). OfferRow 사진 48·간격 10·바탕 `#EEF0F2`. StepTimeline 시각 자리: 이름 아래. BalanceCard 2초 되돌리기는 컨테이너. ConfirmCard `children` 선택. FaceRating 누름 0.6(DR-30). YongiAvatar 72·80은 DR-47 표에 포함.

### DR-37 읽어 주기 prop
- TxRow: `direction: 'in' | 'out'` prop 추가, 읽기 글 "{이름}, {금액} {들어옴|나감}". StepTimeline: 줄마다 `statusLabel` prop 추가, 읽기 글에 상태 포함.

### DR-42 새 부품값: 정본(보드)
- StarRating 별 30·채운 별 `accent`(종 색 아님). PhotoStrip 칸 62·간격 6·올리는 중 PulseDots·실패 danger 테두리. ShareToggle 체크 18·칸 모서리 7. HoldMeter 남은 날 26·막대 8. MarketRow 사진 56·모서리 12·부제 13. VerifiedMark 방패 13. YongiProfile 88 in 120. OptionRow·ServiceRow·HandoffBar 진행 중·비활성은 DR-30 규칙. TrainLeg "출발"·"도착", PhotoStrip "사진" 읽기 글 prop 추가.

### DR-47 YongiAvatar 크기: `tokens.json` 반영 완료
얼굴 `size.yongi [20,24,36,56,64,72,76,80,88,120]`, 알림 바탕 원 `size.yongiBg [112,120]`. 부품 문서 크기 표를 이 값으로 고친다. YongiProfile은 88 in 120(84/112 버림).

### DR-48 RadioRow 모서리
14(`radius.field`)로 정본. 부품·화면 문서의 12를 14로 고친다.

### DR-52 서명 화면 표시 방식(Y-27)
- 전체 화면 모달 유지, iOS 쓸어 닫기는 쓰지 않는다. 취소는 화면 안 "취소" 버튼으로만. 이유: 시트(pageSheet)로 바꾸면 PouchiSign/PouchiSignPay 보드를 다시 그려야 하고, 서명은 되돌릴 수 없는 결제 직전 단계라 실수로 쓸어 닫히지 않는 편이 안전하다. `navigation.md` Y-27을 "iOS 모달, 버튼 취소"로 고친다.

### DR-60 알림 꺼짐 배너
새 `NoticeRow` 부품으로 뽑는다(Panel과 별개): radius 20, padding `12 12 12 16`, 가로 줄(글 + 오른쪽 알약). 오른쪽 알약 = PillButton `sm`(높이 36, 테두리 1 `line`, 글 13/600). 값은 AlertsOff 보드. (A군 INDEX 결정과 같음)

### DR-61 시트 맨 위 손잡이
OS formSheet 손잡이에 맡긴다. 부품이 직접 그리지 않음. Sheet·chat-menu 문서대로. 보드(`.dc.html`)가 그린 40x5 `#D5D9DE`는 자리 표시용일 뿐 실제로는 OS가 그린다. (A군 INDEX 결정과 같음)

---

## 4. 보류 (호재 님 결정 필요: 결정 전 만들지 않음)

- **DR-64 중고 연습 상대 표시**: "에이전트 몇 개 띄워 놓을까" 결정 전. 하기로 하면 필요: 연습 상대 매물 줄, 거래 카드, 이야기 진행 카드, 내 목록의 "연습 상대" 표시 글, "돈은 실제 테스트넷 에스크로에 묶여요" 안내.
- **기억 기능**(나>용이 노트, "기억해 둘까요" 카드): 범위 미정.
- **여러 캘린더 고르기**: 하나 이상 캘린더 선택 UI 미정.

이 셋은 결정이 오면 새 DR로 연다.
