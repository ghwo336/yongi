# subscription-mock: 커피 구독 (목)

- 무엇: 정기 결제 목. 상품 하나(아메리카노), 회차마다 견적과 접수. 구독 행, 주기, 남은 횟수, 멈추기는 서버 subscriptions 모듈이 갖는다 (이 연결에 없다).
- 데이터 출처와 약관: 목 (`fixtures/products.json`). 실제 구독처 없음. 약관 해당 없음. 시험용 값: 아메리카노 4,500원과 "매주 월요일"은 시안(sub-round.md, recurring.md)의 값이다. 상품 id `americano`는 위키에 없어 임시로 둔 값이다.
- 인증: 없음
- 읽기, 쓰기: 읽기는 목 상품. 쓰기는 `ctx.mock.state`의 회차 접수 한 줄(errandRef 키).
- LLM에 넘기는 칸: `productName`, `price`, `schedule` (모두 `ExternalText`)
- 호출 한도와 시간 제한: 외부 호출 없음. `ctx.signal`이 중단되면 UNAVAILABLE.
- 목 스위치 (`ctx.mock.switches('subscription-mock')`):
  - `priceChanged` true: 다음 회차 견적의 단가가 10% 오르고 원 아래는 버린다 (4,500원이면 4,950원). 서버가 확인 직전에 다시 견적을 내 금액을 비교해 `QUOTE_CHANGED`로 잡는다 (subscription.md "가격이 오름").
  - `enabled` false: 구독처 서비스 종료 데모. search, getOffer, quote가 `UNAVAILABLE`. 이미 결제된 회차의 place는 계속 된다. 서버가 구독을 `ended`로 둔다 (subscription.md 예외 표).
  - 거절, 매진, 단계 시간 스위치는 이 서비스에서 쓰지 않는다 (진행 단계가 없다).
- 동작 요약
  - `quote`: 회차마다 새 견적. 줄 이름은 "아메리카노 N회차"이고 `subscriptionId`는 `Quote.offerRef`(`<상품 id>@<subscriptionId>`)에 묶는다 (줄 이름은 화면에 나갈 수 있어 내부 id를 넣지 않는다). 회차마다 해시가 다르다. 만료는 회차 확인 시간(기본 12시간, subscription.md)과 같게 두었다.
  - `place`: 결제 증거가 견적과 맞아야 한다. 같은 `errandRef`는 첫 결과(`externalRef`, `outcome: 'done'`)를 돌려준다. `place`는 `enabled`를 보지 않는다 (결제는 이미 판정됐고 스위치는 새 요청부터 적용된다, mock-services.md). 같은 `errandRef`의 place가 다른 `quoteHash`로 오면 `PRICE_CHANGED`로 알린다. 진행 단계(`substep`)는 없다.
  - `cancel`, `status`, `hold`: 없음 (1차 환불 없음, mock-services.md).
- (확인) 계약은 `docs/wiki/tech/connectors/services/subscription-mock.md`, `product/errands/subscription.md`.
