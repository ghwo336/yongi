# google-calendar: 구글 캘린더 (읽기, 뼈대)

- 무엇: 앞으로 7일 일정을 읽어 먼저 제안의 재료로 준다. 심부름 종류 없음 (dataSource, `kinds: []`).
- 상태: **인터페이스 뼈대만 있다.** OAuth(기기 PKCE, 서버 코드 교환)와 실제 Google Calendar 호출은 구현하지 않았다 (단계 6, 실제 자격 증명 필요, `docs/wiki/tech/connectors/google-calendar.md`). 설정(`createGoogleCalendar(config)`)이 없으면 `read`는 `UNAVAILABLE`로 거절한다. 설정이 있어도 `ctx.connection`이 없거나 만료면 `AUTH_EXPIRED`.
- 데이터 출처와 약관: Google Calendar API (공식). 약관 확인 날짜 없음 (확인 필요: 호재 님, 앱 검증과 심사는 열린 질문).
- 인증: 사용자 연결 (읽기 전용 일정 범위). 토큰은 서버 connectors 모듈의 `withConnection`이 `ctx.connection`으로 넣는다. 이 연결은 토큰을 저장하지 않고 DB를 읽지 않는다.
- 읽기, 쓰기: 읽기만. 일정을 만들거나 고치지 않는다.
- LLM에 넘기는 칸: `title`, `start`, `end`, `attendeeCount`, `location`(있을 때만). 참석자 이메일, 이름, 설명 본문은 `CalendarItem`에 칸이 없다 (일정 id는 `idHash`만).
- 호출 한도와 시간 제한: 읽기 함수 호출에 8초 시간 제한과 중단 신호를 합쳐 넘기고, 돌려받은 값은 zod로 확인한다 (틀리면 `UNAVAILABLE`). 호출 한도 숫자는 실제 구현이 생기면 적는다.
- 목 스위치: 없음. 실제 구현은 녹화 응답과 테스트 계정으로 시험한다.
- (미확인) 실제 호출과 OAuth 동작. 이 뼈대는 계약 모양과 거절 규칙만 시험한다.
