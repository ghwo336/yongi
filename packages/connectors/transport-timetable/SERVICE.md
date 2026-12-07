# transport-timetable: 열차 시간표 조회

- 무엇: 출발역, 도착역, 날짜로 열차 목록과 시각. 조회 전용. 결제 없음, 체인 서비스 id 없음.
- 데이터 출처와 약관: 실제 소스는 아직 없다 (스파이크 K1, 제공 기관, 약관, 실시간 여부 미확인). 지금 구현은 소스 포트(`TimetableSource`)와 녹화한 목 시간표(`fixtures/trains.json`)뿐이다. 실제 소스(공공데이터포털 열차 정보 같은 공식 공개 데이터)가 정해지면 `client.ts`로 `TimetableSource`를 구현해 `createTransportTimetable(source)`에 넣는다. k-skill `railway-timetable`의 코드는 가져오지 않는다 (Y-11, AGPL 프록시 금지). 약관 확인 날짜: 없음 (확인 필요: 호재 님, K1). 시험용 값: 서울에서 부산 가는 KTX 08:00, 08:30, 09:00 셋만 시안 train-pick.md의 값이고, 나머지 서울 부산과 부산 서울 하루치는 `mock: true`로 표시한 목 값이다 (실제 시간표가 아니다). 다른 구간은 빈 목록이다. 기본 개수(limit)는 3이라 더 보려면 `limit`을 준다. 날짜는 무엇이든 같은 시각표를 그 날로 옮긴다.
- 인증: 서버 키 (실제 소스가 키를 쓴다면). 지금은 없음. 키는 `EXPO_PUBLIC_*`에 두지 않는다. `createTransportTimetable(unconfiguredTimetableSource)`는 키가 없을 때 `UNAVAILABLE`로 거절하는 모양이다.
- 읽기, 쓰기: 읽기만. 연결 안에 저장하는 것은 없다 (`ctx.mock` 안 씀).
- LLM에 넘기는 칸: `depStation`, `arrStation`, `depTime`, `arrTime`, `trainType` (모두 `ExternalText`)
- 호출 한도와 시간 제한: 소스 호출에 8초 시간 제한(`TIMETABLE_TIMEOUT_MS`)과 `ctx.signal`을 합친 신호를 넘긴다. 소스가 던진 오류와 모양이 틀린 응답은 `UNAVAILABLE`, 소스가 던진 `ConnectorError`(예: `RATE_LIMITED`)는 그대로. 호출 한도 숫자는 실제 소스가 정해지면 적는다.
- 목 스위치: 없음 (녹화 응답으로 시험).
- 동작 요약
  - `search`: `depStation`, `arrStation`, `date`가 모두 있어야 한다 (없으면 빈 목록, 묻는 것은 에이전트). `time`은 그 시각 이후 출발, `arriveBy`는 그 시각 이전 도착. 출발 순. 기본 3개.
  - `getOffer`: offerRef `t:<출발역>:<도착역>:<YYYY-MM-DD>:<HHmm>`을 풀어 그 열차를 다시 찾는다. 없으면 `NOT_FOUND`.
  - 가격은 주지 않는다 (`priceAokrw` 없음). 목 가격은 `transport-mock`이 붙인다.
- (확인) 조회 전용 수준은 k-skill README(2026-11-30)와 `docs/wiki/tech/connectors/transport.md`. (미확인) 실제 소스, 약관, 실시간 여부.
