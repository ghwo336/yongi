# 2026-11-30b 넘김 (전체 묶음)

- 보낸 곳: 디자인 세션 (claude.ai 캔버스 "AI 심부름 앱 시안").
- 첫 38장을 고친 것과 DR-01 ~ DR-25를 푼 새 보드를 합친 **전체 묶음**이다. 옛 `2026-11-30` 묶음은 이것으로 바뀌었다.
- 닫은 DR: DR-01 ~ DR-26 (`docs/wiki/log/design-requests.md`).
- 2026-12-01 더함: 중고 거래 보드 10장 (DR-26, Y-17: SellDraft, WantDraft, PeerTalk, DealSeller, DealBuyer, DealHandoff, DealHold, DisputeSheet, DealDone, MyMarket)과 Me 보드의 "중고 거래" 줄.
- 하네스가 보여야 할 상태: 각 화면 문서의 "상태" 표와 부품 문서의 "상태" 목록.
- 보드 93장.

| 보드 | 화면 | 라우트 / 자리 | 화면 문서 |
| --- | --- | --- | --- |
| `Alerts.dc.html` | 알림 설정 | `me/alerts` | `docs/wiki/design/screens/me/alerts.md` |
| `AlertsOff.dc.html` | 알림 설정: 기기 알림 꺼짐 | `me/alerts` 기기 권한 꺼짐 | `docs/wiki/design/screens/me/alerts-off.md` |
| `Blocked.dc.html` | 체인에 막혀 못 감 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/chat/blocked.md` |
| `BlockedMore.dc.html` | 막힘: 한 번에 쓸 돈, 서비스 꺼짐 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/chat/blocked-more.md` |
| `BlockedMore2.dc.html` | 막힘: 쉬는 중, 본인 인증 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/chat/blocked-more-2.md` |
| `Calendar.dc.html` | 일정 보고 먼저 제안 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/more-errands/calendar.md` |
| `CalendarConnected.dc.html` | 캘린더 연결 직후 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/more-errands/calendar-connected.md` |
| `CalendarExpired.dc.html` | 캘린더 연결 끊김 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/more-errands/calendar-expired.md` |
| `Call.dc.html` | 통화 중 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/more-errands/call.md` |
| `CallBlocked.dc.html` | 걸기 전 막힘 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/more-errands/call-blocked.md` |
| `CallConfirm.dc.html` | 전화 걸기 전 확인 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/more-errands/call-confirm.md` |
| `CallDeclined.dc.html` | 가게가 AI 전화를 거절 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/more-errands/call-declined.md` |
| `CallDone.dc.html` | 가게 통화 끝 요약 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/more-errands/call-done.md` |
| `CallInterject.dc.html` | 통화 중 한마디 전하기 | `(tabs)/index` (통화 중 입력창) | `docs/wiki/design/screens/more-errands/call-interject.md` |
| `CallNoAnswer.dc.html` | 가게가 전화를 안 받음 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/more-errands/call-no-answer.md` |
| `Cancel.dc.html` | 예약 취소 시트 | `errands/[id]/cancel` (formSheet) | `docs/wiki/design/screens/history/cancel.md` |
| `CardStates.dc.html` | 카드 상태: 씀, 지남, 서명 취소 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/chat/card-states.md` |
| `ChatMenu.dc.html` | 대화 메뉴 시트 | `chat-menu` (formSheet) | `docs/wiki/design/screens/chat/chat-menu.md` |
| `ComposerTyping.dc.html` | 입력창: 글을 쓰는 중 | `(tabs)/index` 입력창 상태 | `docs/wiki/design/screens/chat/composer-typing.md` |
| `Confirm.dc.html` | 주문 전 한 번 확인 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/chat/confirm.md` |
| `DealBuyer.dc.html` | 성사 확인: 구매자 (결제) | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/market/deal-buyer.md` |
| `DealDone.dc.html` | 정산 끝과 별점 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/market/deal-done.md` |
| `DealHandoff.dc.html` | 건네기: 만나는 날 진행 카드 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/market/deal-handoff.md` |
| `DealHold.dc.html` | 받은 뒤 3일: 남은 날 카드 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/market/deal-hold.md` |
| `DealSeller.dc.html` | 성사 확인: 판매자 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/market/deal-seller.md` |
| `DeleteAccount.dc.html` | 계정 지우기 | `me/delete` | `docs/wiki/design/screens/me/delete-account.md` |
| `Detail.dc.html` | 심부름 상세 | `errands/[id]` | `docs/wiki/design/screens/history/detail.md` |
| `DisputeSheet.dc.html` | 이의 걸기 시트 | `market/dispute/[id]` (formSheet) | `docs/wiki/design/screens/market/dispute-sheet.md` |
| `Errands.dc.html` | 심부름 내역 | `(tabs)/errands` | `docs/wiki/design/screens/history/errands.md` |
| `ErrandsEmpty.dc.html` | 내역 없을 때 | `(tabs)/errands` 빈 상태 | `docs/wiki/design/screens/history/errands-empty.md` |
| `ErrandsTabEmpty.dc.html` | 하는 중 탭이 비었을 때 | `(tabs)/errands` 탭 빈 상태 | `docs/wiki/design/screens/history/errands-tab-empty.md` |
| `Grant.dc.html` | 서비스 켜기와 한도 시트 | `grant/[serviceId]` (formSheet) | `docs/wiki/design/screens/chat/grant.md` |
| `GrantEdit.dc.html` | 쓸 돈 정하기: 한 줄 고치기 | `grant/[serviceId]` 시트 안 (같은 라우트, 고치는 단계) | `docs/wiki/design/screens/chat/grant-edit.md` |
| `HandoffDone.dc.html` | 넘긴 뒤 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/refund/handoff-done.md` |
| `Home.dc.html` | 홈 (대화 없을 때) | `(tabs)/index` 빈 상태 | `docs/wiki/design/screens/chat/home.md` |
| `InputError.dc.html` | 입력 오류 (권한 고치기) | `perms/[serviceId]` 오류 상태 | `docs/wiki/design/screens/perms/input-error.md` |
| `Login.dc.html` | 파우치 로그인 대기 | `(auth)/login` | `docs/wiki/design/screens/onboarding/login.md` |
| `Main.dc.html` | 대화: 확인한 뒤 보증금 들고 가는 중 | `(tabs)/index` | `docs/wiki/design/screens/chat/main.md` |
| `Me.dc.html` | 나 | `(tabs)/me` | `docs/wiki/design/screens/me/me.md` |
| `MeNew.dc.html` | 나, 처음 (인증 안 됨) | `(tabs)/me` 처음 상태 | `docs/wiki/design/screens/me/me-new.md` |
| `MyMarket.dc.html` | 내 중고 거래 | `me/market` | `docs/wiki/design/screens/market/my-market.md` |
| `NoFunds.dc.html` | 잔액 부족 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/alerts/no-funds.md` |
| `NoFundsResume.dc.html` | 잔액 부족: 채운 뒤 이어하기 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/alerts/no-funds-resume.md` |
| `Notify.dc.html` | 알림 허락 | `(auth)/notify` | `docs/wiki/design/screens/onboarding/notify.md` |
| `Offline.dc.html` | 연결 끊김 | 대화 위 `Banner` | `docs/wiki/design/screens/alerts/offline.md` |
| `OfflinePaid.dc.html` | 연결 끊김: 서명 뒤 | 대화 위 `Banner` (`(tabs)/index`) | `docs/wiki/design/screens/alerts/offline-paid.md` |
| `OrderDone.dc.html` | 주문: 도착과 평가 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/chat/order-done.md` |
| `OrderLive.dc.html` | 주문: 결제 뒤 가져오는 중 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/chat/order-live.md` |
| `OverLimit.dc.html` | 한도 넘어서 물어봄 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/chat/over-limit.md` |
| `Paused.dc.html` | 모두 멈춤 | `(tabs)/perms` 멈춤 상태 | `docs/wiki/design/screens/perms/paused.md` |
| `PausedHalf.dc.html` | 앱만 멈춤 (체인 서명 전) | `(tabs)/perms` 서버만 멈춤 | `docs/wiki/design/screens/perms/paused-half.md` |
| `PeerTalk.dc.html` | 용이끼리 이야기 카드 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/market/peer-talk.md` |
| `PermEdit.dc.html` | 권한 고치기 | `perms/[serviceId]` | `docs/wiki/design/screens/perms/perm-edit.md` |
| `Perms.dc.html` | 내 권한 | `(tabs)/perms` | `docs/wiki/design/screens/perms/perms.md` |
| `PermsEmpty.dc.html` | 맡긴 서비스가 없을 때 | `(tabs)/perms` 빈 상태 | `docs/wiki/design/screens/perms/perms-empty.md` |
| `Pick.dc.html` | 용이 고르기와 이름 | `(auth)/pick` | `docs/wiki/design/screens/onboarding/pick.md` |
| `PickGate.dc.html` | 용이 고르기 (게이트로 바로 옴) | `(auth)/pick` 뒤로 없음 | `docs/wiki/design/screens/onboarding/pick-gate.md` |
| `PouchiSign.dc.html` | 파우치 승인 대기 | `sign` | `docs/wiki/design/screens/chat/pouchi-sign.md` |
| `PouchiSignPay.dc.html` | 파우치 승인 대기: 결제 | `sign` | `docs/wiki/design/screens/chat/pouchi-sign-pay.md` |
| `Push.dc.html` | 잠금 화면 알림 | (OS 푸시) | `docs/wiki/design/screens/alerts/push.md` |
| `PushMore.dc.html` | 푸시 문구 나머지 | (OS 푸시) | `docs/wiki/design/screens/alerts/push-more.md` |
| `Receipt.dc.html` | 마루 체인 영수증 | `errands/[id]/receipt` | `docs/wiki/design/screens/history/receipt.md` |
| `Recurring.dc.html` | 정기 결제 걸기 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/chat/recurring.md` |
| `RefundAsk.dc.html` | 통화 중 동의 질문 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/refund/refund-ask.md` |
| `RefundCall.dc.html` | 상담원과 통화 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/refund/refund-call.md` |
| `RefundCheck.dc.html` | 환불 들어왔는지 묻기 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/refund/refund-check.md` |
| `RefundConfirm.dc.html` | 환불 전화 전 확인 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/refund/refund-confirm.md` |
| `RefundDone.dc.html` | 환불 접수 완료 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/refund/refund-done.md` |
| `RefundHandoff.dc.html` | 내 폰으로 넘기는 중 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/refund/refund-handoff.md` |
| `RefundReceipt.dc.html` | 환불 영수증 | `errands/[id]/receipt` 환불 (`?kind=refund`) | `docs/wiki/design/screens/history/refund-receipt.md` |
| `RefundTimeout.dc.html` | 상담원 대기 상한 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/refund/refund-timeout.md` |
| `RefundWait.dc.html` | 고객센터 기다리는 중 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/refund/refund-wait.md` |
| `ReserveNoSeat.dc.html` | 예약: 자리 없음, 다른 시간 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/chat/reserve-no-seat.md` |
| `ReserveOptions.dc.html` | 예약: 후보 셋에서 고르기 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/chat/reserve-options.md` |
| `SellDraft.dc.html` | 팔기: 매물 초안 카드 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/market/sell-draft.md` |
| `ServiceDisconnect.dc.html` | 서비스 연결 끊기 시트 | `me/services/disconnect` (formSheet, `?id=` 서비스 id) | `docs/wiki/design/screens/more-errands/service-disconnect.md` |
| `Services.dc.html` | 연결된 서비스 | `me/services` | `docs/wiki/design/screens/more-errands/services.md` |
| `Species.dc.html` | 용이 바꾸기 | `me/species` | `docs/wiki/design/screens/me/species.md` |
| `SpeciesTheme.dc.html` | 참고 보드 | 없음 | `docs/wiki/design/tokens.md` |
| `Start.dc.html` | 시작 | `(auth)/start` | `docs/wiki/design/screens/onboarding/start.md` |
| `StateFail.dc.html` | 불러오기 실패 (공통) | (공통) 화면 내용 자리. 보드는 `(tabs)/errands` | `docs/wiki/design/screens/history/state-fail.md` |
| `StateLoading.dc.html` | 불러오는 중 (공통) | (공통) 화면 내용 자리. 보드는 `(tabs)/errands` | `docs/wiki/design/screens/history/state-loading.md` |
| `SubRound.dc.html` | 구독: 회차마다 확인 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/chat/sub-round.md` |
| `TopUp.dc.html` | 테스트 돈 받기 (지갑 채우기) | `me/topup` | `docs/wiki/design/screens/me/top-up.md` |
| `Train.dc.html` | KTX 예매 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/more-errands/train.md` |
| `TrainPick.dc.html` | 열차 고르기 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/more-errands/train-pick.md` |
| `TrainTicket.dc.html` | 열차표 상세 | `errands/[id]` | `docs/wiki/design/screens/history/train-ticket.md` |
| `Verify.dc.html` | 본인 인증 | `(auth)/verify` (가입, 주소 `/verify`), `verify-identity` (쌓이는 화면, 주소 `/verify-identity`: 막힘 카드, 나 탭) | `docs/wiki/design/screens/onboarding/verify.md` |
| `Wake.dc.html` | 용이 깨우기 | `(auth)/wake` | `docs/wiki/design/screens/onboarding/wake.md` |
| `Waking.dc.html` | 용이 깨우는 중 | `(auth)/wake` 승인 기다림 | `docs/wiki/design/screens/onboarding/waking.md` |
| `Wallet.dc.html` | 지갑 | `me/wallet` | `docs/wiki/design/screens/me/wallet.md` |
| `WalletEmpty.dc.html` | 지갑 처음 (오간 돈 없음, 복사함) | `me/wallet` 빈 상태 | `docs/wiki/design/screens/me/wallet-empty.md` |
| `WantDraft.dc.html` | 구하기: 조건 카드 | `(tabs)/index` 안 카드 | `docs/wiki/design/screens/market/want-draft.md` |
