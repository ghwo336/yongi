# subscription-mock: 커피 구독 (목)

- 무엇: 정기 결제 목. 상품 하나(아메리카노), 회차마다 견적과 접수. 구독 행, 주기, 남은 횟수, 멈추기는 서버 subscriptions 모듈이 갖는다 (이 연결에 없다).
- 데이터 출처와 약관: 목 (`fixtures/products.json`). 실제 구독처 없음. 약관 해당 없음. 시험용 값: 아메리카노 4,500원과 "매주 월요일"은 시안(sub-round.md, recurring.md)의 값이다. 상품 id `americano`는 위키에 없어 임시로 둔 값이다.
- 인증: 없음
- 읽기, 쓰기: 읽기는 목 상품. 쓰기는 `ctx.mock.state`의 회차 접수 한 줄(errandRef 키).
- LLM에 넘기는 칸: `productName`, `price`, `schedule` (모두 `ExternalText`)
- 호출 한도와 시간 제한: 외부 호출 없음. `ctx.signal`이 중단되면 UNAVAILABLE.
- 목 스위치 (`ctx.mock.switches('subscription-mock')`):
  - `priceChanged` true: 다음 회차 견적의 단가가 10% 오른다 (4,500원이면 4,950원). 해시가 바뀌므로 서버의 확인 직전 재견적 비교가 `QUOTE_CHANGED`로 잡는다 (subscription.md "가격이 오름").
  - `enabled` false: 구독처 서비스 종료 데모. search, getOffer, quote, place가 `UNAVAILABLE`. 서버가 구독을 `ended`로 둔다 (subscription.md 예외 표).
  - 거절, 매진, 단계 시간 스위치는 이 서비스에서 쓰지 않는다 (진행 단계가 없다).
- 동작 요약
  - `quote`: 회차마다 새 견적. 줄 이름에 회차와 `subscriptionId`가 들어가 회차마다 해시가 다르다. 만료는 회차 확인 시간(기본 12시간, subscription.md)과 같게 두었다.
  - `place`: 결제 증거가 견적과 맞아야 한다. 같은 `errandRef`는 첫 결과(`externalRef`, `outcome: 'done'`)를 돌려준다. 진행 단계(`substep`)는 없다.
  - `cancel`, `status`, `hold`: 없음 (1차 환불 없음, mock-services.md).
- (확인) 계약은 `docs/wiki/tech/connectors/services/subscription-mock.md`, `product/errands/subscription.md`.
