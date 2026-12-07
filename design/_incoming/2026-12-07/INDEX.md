# 2026-12-07 넘김 (A군: 실기기에서 바로 보이는 것)

- 보낸 곳: 디자인 세션. 급한 A군 먼저.
- 캔버스 "AI 심부름 앱 시안"의 "새 시안 A (DR)" 페이지에도 있다.

| 보드 | 닫는 DR | 화면 |
| --- | --- | --- |
| `TopUpEmpty.dc.html` | DR-58 | 지갑 채우기: 받기 창구가 아직 안 열렸을 때. 안내 + 주소(복사) |
| `VerifySignFail.dc.html` | DR-59 | 본인 인증 소개에서 파우치 서명을 못 받아 멈췄을 때 |
| `VerifyServerError.dc.html` | DR-57 | KYC 서버에 연결 못 함 |
| `VerifyChainUnconfirmed.dc.html` | DR-57 | 휴대폰 승인은 끝났지만 체인에서 아직 확인 안 됨 |
| `LoginOffline.dc.html` | DR-53 | 파우치 로그인 중 연결 끊김 (검정 Banner + 다시 시도) |
| `ChatBottomFade.dc.html` | DR-62 | 대화가 떠 있는 입력창·탭바 밑으로 사라질 때. 흰 띠 대신 그라데이션 |
| `ComponentStates.dc.html` | DR-30, DR-54 | 부품 상태 시트: BlockButton/Pill/Text/Switch/TextField/Chip/PulseDots/뒤로: 기본·비활성·진행중·누름·초점·오류 |

## 결정 (디자인 세션)
- **DR-54 뒤로 버튼 비활성**: ComponentStates에 포함. 뒤로 아이콘 투명도 0.4.
- **DR-30 누름**: 전체 투명도 0.6 (feedback.md와 같게). 비활성 버튼은 회색 바탕(#F2F3F5) + 흐린 글(#A3A9B0) + 그림자 없음. 진행 중 버튼은 바탕 그대로 + 글 0.7 + 점 3개.
- **DR-57 이름·생년월일 오류**: 새 보드 없이 VerifyFormError의 필드 오류 패턴(1.5px danger 테두리 + danger 안내)을 그대로 쓴다. 틀린 칸만 표시.
- **DR-62 대화 아래 띠**: 바닥에서 입력창·탭바를 흰 바탕으로 띄우고, 그 위 56 높이 `linear-gradient(transparent→#FFF)`로 목록을 흐린다. 임시 흰 띠(170, 위 24 흐림)를 대체. 토큰: 그라데이션 높이 56.

## 결정이 필요(디자인 아님)이지만 제안으로 정함
- **DR-61 시트 맨 위 손잡이**: **OS 손잡이에 맡긴다** (formSheet 기본). 부품이 직접 그리지 않음. chat-menu.md와 Sheet 문서에 이미 "OS 손잡이"로 적혀 있어 그대로 확정.
- **DR-60 알림 꺼짐 배너**: 새 모양 아님. AlertsOff 보드의 "기기 설정에서 알림이 꺼져 있어요" 줄(F2F3F5, radius 20, 가로, 오른쪽 '설정 열기' pill)을 `NoticeRow` 부품으로 뽑는다(Panel과 별개). 값은 그 보드에서.
- **DR-34 화면 틀·제목·설명**: 가입/대화 틀을 `ScreenFrame`(세이프에어리어+헤더 자리)·`ScreenTitle`(title1 + 설명)로 부품화. 지금 임시 인라인 스타일을 이 둘로 바꾼다. 값은 토큰(space.screenOnboarding 24, title1 26/line 34).

## 브랜드 (DR-55 앱 아이콘): `brand/`
- `app-icon-1024.png` iOS·일반 앱 아이콘(정사각, 모서리 없음, 투명 없음).
- `adaptive-foreground-1024.png` Android 적응형 전경(투명, 안전영역 안) + 적응형 배경색 **#FBE6EE**.
- `logo-1024.png` 파우치 콘솔·구글 OAuth 동의 화면용.
- 자세한 규격은 `brand/README.md`. 작은 크기는 이 마스터에서 생성.

## UX 보강 (같은 날, 호재 님 요청)
- `TopUpEmpty.dc.html` 주소 옆 복사 아이콘(두 네모) 버튼 추가. 아래 "주소 복사" 큰 버튼은 그대로.
- **지갑 새로고침**: `Wallet.dc.html`(이 파일은 `../2026-11-30b/Wallet.dc.html`에 갱신해 둠) 머리 오른쪽에 새로고침 버튼 추가. 잔액·최근 내역 다시 읽기. 당기면 새로고침(pull-to-refresh)도 같이 두면 좋다.

## DR-63 후보 세부보기 (시트)
- 결정: 후보 줄을 누르면 **세부 시트**(formSheet, OS 손잡이)가 열리고 거기서 고른다. 줄 옆 별도 버튼 없음.
- `ReserveDetail.dc.html` 식당: 위치, 빈 시간, 보증금, 취소 규칙 → "이 가게로 정하기".
- `TrainDetail.dc.html` 열차: 소요·정차, 등급(일반실/특실) 가격·남은 자리를 라디오로 고름 → "{등급}로 정하기".
- `OrderDetail.dc.html` 주문: 메뉴 옵션 체크(가격 +), 합계는 버튼에 → "담기 · {합계}".
- 적용 화면: ReserveOptions, TrainPick, (주문 흐름). 줄의 href를 세부 시트로 바꾸고, 시트의 버튼이 확인 카드로 간다.
