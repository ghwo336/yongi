# google-calendar: 구글 캘린더 (읽기)

- 무엇: 앞으로 7일 일정을 읽어 먼저 제안의 재료로 준다. 심부름 종류 없음 (dataSource, `kinds: []`).
- 상태: 읽기 구현이 있다 (`google-api.ts`, 녹화 응답으로만 시험했다, 실제 구글 호출은 미확인). OAuth(기기 PKCE, 서버 코드 교환)는 서버 connections 모듈이 한다. 설정(`createGoogleCalendar(config)`)이 없으면 `read`는 `UNAVAILABLE`로 거절하고, 서버는 구글 호출을 설정한 `googleCalendarLive`를 등록한다. 설정이 있어도 `ctx.connection`이 없거나 만료면 `AUTH_EXPIRED`.
- 데이터 출처와 약관: Google Calendar API (공식). 약관 확인 날짜 없음 (확인 필요: 호재 님, 앱 검증과 심사는 열린 질문).
- 인증: 사용자 연결 (읽기 전용 일정 범위). 토큰은 서버 `ConnectionsService.withConnection`이 풀고(만료면 갱신 토큰으로 갱신) `ctx.connection`으로 넣는다. 이 연결은 토큰을 저장하지 않고 DB를 읽지 않는다.
- 읽기, 쓰기: 읽기만. 일정을 만들거나 고치지 않는다.
- LLM에 넘기는 칸: `title`, `start`, `end`, `attendeeCount`, `location`(있을 때만). 참석자 이메일, 이름, 설명 본문은 `CalendarItem`에 칸이 없다 (일정 id는 `idHash`만).
- 읽는 법: `events.list`, 기본 캘린더(`primary`), `singleEvents=true`, `orderBy=startTime`, 한 번에 50개 (`CALENDAR_MAX_EVENTS`, 페이지 넘김 없음), `fields`로 받을 칸을 줄여 설명, 첨부, 회의 링크, 참석자 이메일과 이름은 받지 않는다. 종일 일정은 한국 0시 기준. 취소된 일정은 건너뛴다. 401은 `AUTH_EXPIRED`, 그 밖의 실패는 `UNAVAILABLE`.
- 호출 한도와 시간 제한: 읽기 함수 호출에 8초 시간 제한과 중단 신호를 합쳐 넘기고, 돌려받은 값은 zod로 확인한다 (틀리면 `UNAVAILABLE`). 호출 한도 숫자는 실제 구현이 생기면 적는다.
- 목 스위치: 없음. 실제 구현은 녹화 응답과 테스트 계정으로 시험한다.
- (미확인) 실제 구글 호출 동작. 녹화 응답과 거절 규칙만 시험한다.
