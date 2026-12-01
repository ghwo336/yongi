# order-mock: 음식 주문 (목)

- 무엇: 음식 주문 목. 메뉴 찾기, 견적, 접수, 진행(접수, 조리, 배달, 도착), 가게 거절 데모, 접수 뒤 1분 안 취소와 환불.
- 데이터 출처와 약관: 목 (`fixtures/menus.json`). 실제 가게와 배달 없음. 약관 해당 없음. 시험용 값: 위키가 정한 것은 김밥 2줄 7,000원(단가 3,500원)과 어묵 2,500원(시안 confirm.md)뿐이다. 가게 이름 "테스트 분식집"은 위키에 없는 임시 값이다.
- 인증: 없음
- 읽기, 쓰기: 읽기는 목 메뉴. 쓰기는 `ctx.mock.state`의 주문 한 줄(errandRef 키). 패키지 메모리에는 아무것도 두지 않는다.
- LLM에 넘기는 칸: `menuName`, `price`, `options`, `shopName` (모두 `ExternalText`)
- 호출 한도와 시간 제한: 외부 호출 없음. `ctx.signal`이 중단되면 UNAVAILABLE.
- 목 스위치 (`ctx.mock.switches('order-mock')`, 운영자 `POST /admin/mocks/order-mock`):
  - `enabled` false: search, getOffer, quote가 `UNAVAILABLE`. 진행 조회, 취소, 이미 결제된 주문의 place는 계속 돈다.
  - `rejectRate` 0~1: `errandRef`로 정한 결정적 추첨. 걸리면 첫 단계 시각에 `outcome: 'rejected'`. 거절된 주문은 1분이 지나도 취소(환불)된다.
  - `soldOutRate` 0~1: 메뉴별 결정적 추첨. 걸린 메뉴는 `available: false`, 견적은 `SOLD_OUT`.
  - `priceChanged` true: 다음 견적의 단가가 10% 오르고 원 아래는 버린다. 서버가 확인 직전에 다시 견적을 내 금액을 비교한다 (payment-flow.md, `QUOTE_CHANGED`). 해시도 따라 바뀐다.
  - `stepSec`: 단계 시간 (기본 30초, 위키가 정하지 않은 값). 접수 때 상태에 박아 이후 스위치 변경은 이미 접수된 주문에 닿지 않는다.
- 동작 요약
  - 견적: 줄 = 메뉴 x 수량, 옵션 x 1. 만료 10분. `quoteHash` = keccak(정규화 JSON, Y-16 2번).
  - `place`: 결제 증거가 견적(해시, 금액, errandRef)과 맞아야 한다. 같은 `errandRef`는 첫 결과를 돌려준다. `place`는 `enabled`를 보지 않는다 (결제는 이미 판정됐고 스위치는 새 요청부터 적용된다, mock-services.md). 같은 `errandRef`의 place가 다른 `quoteHash`로 오면 `PRICE_CHANGED`로 알린다.
  - `status`: 접수 시각과 `stepMs`로 계산한다 (accepted, cooking, delivering, arrived + done).
  - `cancel`: 접수 뒤 1분까지 또는 가게 거절 뒤. `ctx.mock.refund`를 부르고 `refundable: true`. 그 밖은 `too_late`, 도착 뒤는 `already_done`.
- (확인) 위의 계약은 `docs/wiki/tech/connectors/services/order-mock.md`와 `interface.md`.
