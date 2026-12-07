# 개발 에이전트에게 (2026-12-07 2차 넘김)

용이 앱. 디자인 리드 세션이 남은 DR을 일괄로 닫았다. 아래대로 반영해 줘.

## 읽을 것
1. `design/_incoming/2026-12-07/DECISIONS.md`: **정본**. 카피·토큰·부품 스펙 결정 전부.
2. `design/_incoming/2026-12-07/INDEX.md`: 보드 목록(1차 A군 + 2차).
3. 새 보드: 같은 폴더의 `*.dc.html`.
4. `docs/wiki/log/design-requests.md`: 닫은 DR 상태(29~65) 확인.

## 할 일
1. **토큰**: `design/tokens.json`은 이미 고쳤다(DR-29·47). `packages/ui/src/tokens.ts`를 다시 생성하고, 부품 `*.styles.ts`에 박힌 숫자(~210개)를 새 토큰(space.scale, lineHeight, opacity, size.switch/menuRow/yongi, elevation)으로 바꿔 나가.
2. **새 화면·카드**: 아래 보드를 화면/부품으로 만든다.
   - 키보드 열림 대화(DR-34/62): 입력창을 키보드 위에 도킹(KeyboardAvoidingView 확정), MessageList 바닥 정렬로 마지막 말풍선이 입력창에 붙게. 빈 공간 금지. `ChatKeyboard`, `ChatKeyboardEmpty`.
   - `AskCard`(DR-38): 심부름 전 선택지 질문 카드. 누르면 `send`로 선택을 보냄. errandId 없음.
   - `Checking`(DR-43): 승인 뒤 서명 떠남 → "확인하는 중" 카드.
   - `OfflineLiveCard`(DR-50/51): 버튼 있는 진행 카드 끊김: 카드 유지, 버튼 비활성, 에스크로 안내.
   - `CancelLate`(DR-41): 늦은 취소 시트. `StoreConfirmed`(DR-41): 가게 확인됨 진행 카드.
   - `RenameYongi`(DR-65): Me "용이 바꾸기" 안 "이름 바꾸기" 줄 → 이 화면. `PATCH /api/me { yongiName }` 재사용.
   - `DetailRefund`(DR-49): Detail에 결제·환불 영수증 두 줄.
3. **작은 부품 상태**(DR-40/42/60): `MoreStates` 보드대로 FaceRating 누른 뒤, PhotoStrip 올리는 중/실패, StarRating 채운 별, ShareToggle 체크, Grant 서명 취소 줄, 시트 불러오기/실패, NoticeRow(알림 배너).
4. **카피**: DECISIONS.md 2절대로 서버 임시 글을 바꾼다(상태 꼬리표, 결제 흐름, 중고 푸시·이야기·질문, 끊김·계정·알림, refundedStuck).
5. **부품 문서 동기화**: DECISIONS.md 3절대로 부품/화면 문서의 불일치 값을 정본으로 고친다(RadioRow 14, YongiAvatar 크기표, LiveCard 값, check-circle 아이콘, TxRow/StepTimeline 읽기 prop 등).
6. 반영 끝난 DR은 `design-requests.md`에서 이미 닫혀 있다. 1b 시안 대조 캡처 때 최종 확인.

## 건드리지 말 것 (보류)
DR-64(연습 상대), 기억 기능, 여러 캘린더: 호재 님 결정 전. 만들지 마.

## 캔버스
claude.ai "AI 심부름 앱 시안" → "새 시안 C (DR)" 페이지에 새 보드가 다 있다. 세부 시트는 "새 시안 B (DR)"(재검토·개선본).
