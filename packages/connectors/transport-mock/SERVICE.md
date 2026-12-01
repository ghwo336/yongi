# transport-mock: KTX 예매 (목)

- 무엇: 시간표 조회 결과에 목 좌석과 목 가격을 붙여 예매하고 출발 전에 취소한다. 진짜 표가 아니다 (화면의 "연습 예매예요. 진짜 표가 아니에요" 한 줄은 서버 `ConfirmCard.mockNote`가 붙인다. 이 패키지는 화면 글을 만들지 않는다).
- 데이터 출처와 약관: 시간표는 `transport-timetable`(`ctx.lookup`으로 offerRef를 풀어 받는다), 좌석과 가격은 목 (`fixtures/fares.json`). 약관 해당 없음. 시험용 값: 좌석 등급 "일반실" 50,000원, "특실" 70,000원은 위키에 없어 이 파일이 임시로 둔 값이다 (실제 요금 아님). 일반실 두 장 100,000원은 한 번에 쓸 돈 기본값 50,000원을 넘는데, train.md가 예고한 모양이다.
- 인증: 없음
- 읽기, 쓰기: 쓰기는 `ctx.mock.state`의 예매 한 줄(errandRef 키). 패키지 메모리에는 아무것도 두지 않는다.
- LLM에 넘기는 칸: `seatClass`, `seatCount`, `together`, `price`. 이 연결은 후보를 만들지 않아(searchable 아님) 칸을 값으로 내보내는 곳이 없다. 서버가 견적 줄에서 쓴다.
- 호출 한도와 시간 제한: 외부 호출 없음. `ctx.lookup.get` 한 번은 서버가 시간 제한과 중단 신호로 감싼다.
- offerRef: `Quote.offerRef` = `m:<시간표 offerRef>|<좌석 등급>|<장수>|<together 1 또는 0>`. 고른 열차와 좌석 조건이 `quoteHash`에 묶이고 `place`가 이것에서 출발 시각, 장수, 함께 앉기를 읽는다. 열차 글은 견적 줄 이름에서 읽는다. `place`는 시간표를 다시 찾지 않고 `ctx.lookup`도 쓰지 않는다. 돈이 나간 뒤라 offerRef를 못 읽어도 취소(환불)가 되는 상태를 남긴다.
- 목 스위치 (`ctx.mock.switches('transport-mock')`):
  - `enabled` false: quote가 `UNAVAILABLE`. 상태 조회, 취소, 이미 결제된 표의 place는 계속 돈다.
  - `soldOutRate` 0~1: 열차와 등급별 결정적 추첨. 걸리면 `SOLD_OUT` (매진 데모).
  - `priceChanged` true: 다음 견적 단가가 10% 오르고 원 아래는 버린다. 서버가 확인 직전에 다시 견적을 내 금액을 비교한다.
  - 거절 스위치(`rejectRate`)는 쓰지 않는다 (위키가 교통 거절을 정하지 않았다).
- 동작 요약
  - `quote`: 줄 하나 = 열차 설명과 좌석 등급 x 장수. 만료 10분. 출발한 열차는 `NOT_FOUND`. 취소 정책: 출발 시각까지 취소, 출발 시각까지 환불.
  - `place`: 결제 증거가 견적과 맞아야 한다. 멱등. `place`는 `enabled`를 보지 않는다 (결제는 이미 판정됐고 스위치는 새 요청부터 적용된다, mock-services.md). 같은 `errandRef`의 place가 다른 `quoteHash`로 오면 `PRICE_CHANGED`로 알린다. `substep: 'ticketed'`, `nextStepAtMs` = 출발 시각, `info`에 열차와 좌석 줄. 좌석은 errandRef로 정한 가짜 값 (함께 앉기면 같은 줄 옆자리). 출발 시각이 지나면 `status`가 `departed` + `done`.
  - `cancel`: 출발 전이면 `refundable: true`와 `ctx.mock.refund`, 두 번 불러도 환불 한 번. 출발 뒤는 `already_done`.
  - `hold`: 없음.
- (확인) 계약은 `docs/wiki/tech/connectors/services/transport-mock.md`, `transport.md`, `product/errands/train.md`.
