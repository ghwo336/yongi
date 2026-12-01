# CLAUDE.md: 용이 앱 작업 진입점

용이(작업명, 앱 이름 미정)는 말로 시키면 찾고, 예약하고, 주문하고, 전화하고, 결제까지 끝내는 AI 심부름 앱이다. 피클, 부이와 같은 종류의 앱이고, 다른 점은 돈이다. 돈은 사용자 지갑에만 있고, 용이가 쓸 수 있는 한도는 앱이 아니라 마루 체인이 지킨다.

- 웹 데모 "시켜용"(`../sikyeoyong`)은 데모로 남는다. 이 저장소는 실기기에서 매일 쓰는 React Native 앱이다 (Y-02).
- 스토어 출시와 일반 공개는 메인넷 뒤에 따로 정한다 (Y-03).

## 1. 읽는 순서 (새 세션은 반드시 이 순서)
1. `docs/wiki/README.md`: 위키 ROOT. 맨 위 **라우팅 표**에서 내 작업 종류를 찾고 그 순서대로 읽는다.
2. `docs/decisions.md`: 모든 결정의 기준. 위키와 다르면 이 파일이 맞다.
3. 라우팅 표가 가리키는 문서들.
4. `docs/wiki/log/open-questions.md`: 막히면 여기부터. 이미 열린 질문일 수 있다.
5. `docs/wiki/log/worklog.md` 마지막 항목: 이전 세션이 어디까지 했는지.

## 2. 절대 규칙
-1. **위키는 절대 git에 커밋하지 않는다.** `docs/` 폴더 전체(`docs/wiki/`, `docs/decisions.md`)는 git 밖에서 따로 관리한다 (호재 결정, 2026-11-30). `.gitignore`에 `docs/`가 있고, 지우거나 예외(`!docs/...`)를 만들지 않는다. `git add -f`로 억지로 넣지 않는다. 위키를 고치는 것은 괜찮다: 파일은 고치되 커밋에 들어가지 않는다. 커밋 전에 `git status`에 `docs/`가 보이면 멈추고 고친다. 코드 커밋 메시지나 PR에 위키 내용을 옮겨 붙이지 않는다 (링크나 문서 경로만).
0. **화면은 시안대로만 만든다.** 시안은 디자인 세션(Claude, 호재 님 대화)이 claude.ai 디자인 캔버스에서 만들고 `design/_incoming/<날짜>/`로 넘긴다. 개발 에이전트는 시안을 만들거나 고치거나 해석해 채우지 않는다. 시안에 없는 화면, 부품, 자리, 크기, 색, 간격, 문구, 움직임이 필요하면 만들지 말고 `docs/wiki/log/design-requests.md`에 요청을 적고 멈춘다. 자세한 절차는 `docs/wiki/design/process.md` (Y-09).
1. **em dash(U+2014)와 en dash(U+2013)를 쓰지 않는다.** 코드 주석, 커밋, 문서, UI 문구 모두. 마침표, 쉼표, 콜론, 괄호로 끊는다.
2. **서버는 돈과 지갑 키를 쥐지 않는다.** 사용자 돈은 사용자 파우치 지갑에만 있다. 서버에 사용자 지갑 키, 대리 송금 키, 사용자 돈을 모아 두는 계정을 만들지 않는다 (Y-04). 중고 거래 돈은 서버 계정이 아니라 MarketEscrow 컨트랙트에 묶이고, 판매자나 원래 구매자에게만 갈 수 있다. 서버의 에스크로 운영자 키는 방향만 정하고 돈을 받을 수 없다 (Y-17, `docs/wiki/tech/contracts/escrow.md`).
3. **LLM에게 돈을 옮기는 도구를 주지 않는다.** LLM 도구는 읽기, 견적 만들기, 확인 카드 띄우기, 전화 걸기 요청(확인 카드만)까지다. 결제와 전화 발신은 사용자가 확인 카드 버튼을 누른 뒤 서버가 1회용 확인 토큰을 검사하고서만 일어난다 (`docs/wiki/safety/consent.md`).
4. **금액은 aokrw 단위 `bigint`로만 다룬다.** DB는 10진 정수 문자열. `number`, 소수, 부동소수점 금지. 표시할 때만 원으로 바꾼다.
5. **비밀을 커밋하지 않는다.** `.env*`, API 키, Twilio 토큰, OpenAI 키, 구글 OAuth 시크릿, 서명 키. 예시는 `.env.example`에 빈 값으로만. 앱 번들(EXPO_PUBLIC_*)에 비밀을 넣지 않는다.
6. **사실과 추론을 구분한다.** 마루, 파우치, 외부 서비스 동작을 문서에 쓸 때 (확인), (추론), (미확인), (확인 필요: 누구)를 붙인다.
7. **결정을 바꾸려면 `docs/decisions.md`부터 고친다.** 날짜, 이유, 누가 정했는지(호재 결정 / Claude 제안)를 남기고, 그다음 위키와 코드를 고친다.
8. **위키를 함께 갱신한다.** 새 문서는 부모 `children`과 ROOT 트리 지도를 같은 작업에서 고친다 (위키는 커밋하지 않는다, 규칙 -1). `python3 -I scripts/check-wiki.py docs/wiki`가 오류 0이어야 한다.
9. **결제와 전화 발신은 자동 재시도하지 않는다.** 실패 원인을 확인하고 같은 멱등 키(`errandRef`, `callRef`)로 사람이 다시 누를 때만 다시 시도한다. 예외 하나: 응답을 네트워크 오류로 못 받았을 때 같은 키로 한 번 다시 묻는 것 (서버가 첫 결과를 돌려준다, 새 실행 아님, `docs/wiki/design/ux/waiting-and-failure.md`).
10. **체인 설정을 하드코딩하지 않는다.** 체인 ID, RPC 주소, 컨트랙트 주소, 프리컴파일 주소는 `packages/shared/src/config`에만 둔다. 다른 코드에도, `.env`에도 두지 않는다 (예시 파일에 체인 값 이름이 없다). 테스트넷 체인 ID(450815)는 바뀔 예정이다.
11. **체인이 하는 일을 과장하지 않는다.** "마루 체인이 막는다"는 PCL 정책이나 우리 컨트랙트가 실제로 막는 경우에만 쓴다. 앱이나 서버가 막는 것은 "앱이 멈춘다"로 쓴다. 파우치 지갑 컨트랙트가 막는 것은 "지갑이 막는다"로 쓴다.
12. **전화는 걸기 전 확인, 첫마디 AI 고지, 정해진 번호 목록 안에서만.** 사용자 번호를 발신번호로 띄우지 않는다 (`docs/wiki/tech/calls/_index.md`).
13. **마루 문서와 파우치 문제를 발견하면 기록한다.** `docs/wiki/maroo/feedback.md`. 데브렐 업무로 이어진다.
14. **프로세스는 내가 띄운 것만, PID로만 끈다.** `pkill -f`, `killall`, `pgrep`으로 찾아 끄기 같은 패턴 종료를 쓰지 않는다. 이 컴퓨터에는 같은 명령(`tsx src/main.ts` 등)으로 도는 다른 프로젝트 프로세스가 있다 (2026-12-01 서버 레인 에이전트의 `pkill -f`가 다른 프로젝트 봇을 껐다). 띄울 때 PID를 저장하고 그 PID로만 끈다 (예: `cmd & echo $! > "$TMPDIR/yongi-api.pid"` → `kill "$(cat "$TMPDIR/yongi-api.pid")"`). `timeout`을 걸어 띄웠으면 따로 끄지 않는다. 테스트 Postgres는 `docker compose -f infra/compose.test.yml down`으로만 끈다.

## 3. 작업 시작 체크리스트
- [ ] 라우팅 표대로 읽었다
- [ ] worklog 마지막 항목과 관련 열린 질문을 봤다
- [ ] 화면 작업이면 시안 보드 파일(`design/_incoming/` 또는 `design/screens/`)과 화면 문서(`docs/wiki/design/screens/<영역>/<화면>.md`)가 둘 다 있다. 없으면 시작하지 않고 요청한다
- [ ] 화면은 화면 문서의 부품 트리 순서대로, 부품은 `docs/wiki/tech/app/ui/<영역>/<부품>.md`의 props와 상태대로 만든다
- [ ] 바꿀 인터페이스가 다른 모듈과 닿는지 확인했다 (`packages/shared` 변경이면 영향 범위를 적는다)

## 4. 작업 종료 체크리스트
- [ ] `git status`에 `docs/`가 없다 (위키 커밋 금지, 절대 규칙 -1)
- [ ] 테스트를 돌렸다 (`docs/wiki/ops/testing.md`)
- [ ] `pnpm verify`가 통과했다 (게이트는 이 명령 하나, 5절. 루트 `package.json`이 생기기 전에는 `python3 -I scripts/check-wiki.py docs/wiki`가 오류 0)
- [ ] 바뀐 규칙을 모듈 문서에 반영했다
- [ ] 새로 안 마루, 파우치 사실은 `docs/wiki/maroo/`에, 문제는 `feedback.md`에 적었다
- [ ] 해결한 질문은 `open-questions.md`에 결론을 적었다
- [ ] `worklog.md`에 오늘 한 일, 막힌 것, 다음 할 일을 남겼다

## 5. 명령어 규약 (대상 폴더가 생기는 커밋에서 루트 package.json에 추가한다)
**게이트는 `pnpm verify` 하나다.** 커밋 전에 이것만 돌린다. `check:*`와 `lint`, `typecheck`, `test`는 verify가 부르는 부분이고, 따로 돌려도 결과는 같다. 규칙 목록은 `docs/wiki/conventions/dev-loop.md` "기계 게이트".

| 명령 | 뜻 |
| --- | --- |
| `pnpm verify` | **게이트.** `scripts/verify.py`: 위키 커밋 금지(`docs/`), 대시, 비밀, 금액, 체인 값, 도구 허용 목록, 시안 주석, 위키 검사, 린트, 타입, 테스트. 오류 0이어야 커밋한다 |
| `pnpm install` | 의존성 설치 |
| `pnpm dev:api` | 서버 실행 |
| `pnpm dev:app` | Expo 개발 빌드 실행 (`expo start --dev-client`) |
| `pnpm dev:call-bridge` | 전화 브리지 실행 (데모, Twilio) |
| `pnpm ui:harness` | RN UI 하네스 (Storybook React Native) |
| `pnpm ui:tokens` | `design/tokens.json` → `packages/ui/src/tokens.ts` 생성 (다시 돌려도 차이 없음, verify UI2가 검사) |
| `pnpm test` / `pnpm lint` / `pnpm typecheck` | 테스트, 린트, 타입 검사 (verify가 부른다) |
| `pnpm db:migrate` / `pnpm db:seed` | 마이그레이션, 목 서비스 시드 |
| `pnpm contracts:build` / `pnpm contracts:test` | `forge build` / `forge test` |
| `pnpm contracts:abi` / `pnpm contracts:abi:check` | forge 산출물 → `packages/shared/src/abi` 생성 / 최신인지 검사 (verify A0) |
| `pnpm contracts:deploy:testnet -- --dry-run\|--run` | PCL 프록시로 테스트넷 배포 (사람이 손으로, 키는 출력하지 않음) |
| `pnpm policy:apply` | PCL 정책 적용. 먼저 `--check`로 현재 값과 차이를 본다 (사람이 손으로, `docs/wiki/tech/contracts/pcl-policies.md`) |
| `pnpm services:sweep -- --dry-run\|--run` | 목 서비스가 받은 테스트넷 돈 회수 (사람이 손으로, `docs/wiki/tech/contracts/mock-services.md`) |
| `pnpm llm:bench` | 실제 모델로 대화 벤치 (수동, 게이트 아님, `docs/wiki/tech/server/agent-runtime.md`) |
| `pnpm check:dash` | em dash, en dash 검사 (verify 규칙 R1) |
| `pnpm check:wiki` | 위키 트리, 상대 링크, 대시 검사 (verify 규칙 R8). 지금 바로 쓸 수 있다 (`python3 -I scripts/check-wiki.py docs/wiki`) |
| `pnpm check:design` | 화면 파일마다 시안 파일이 있는지 검사 (verify 규칙 D0, `docs/wiki/design/process.md` 5절) |

환경 변수 이름의 원본은 예시 파일 5개다 (`apps/api/.env.example`, `apps/api/pouchi.env.example`, `apps/api/escrow.env.example`, `apps/call-bridge/call.env.example`, `apps/app/.env.example`). 이름만 있고 값은 비어 있다. 변수마다 주석에 [필수], [조건 필수], [선택] 표시가 있다. 목록과 뜻은 `docs/wiki/ops/secrets.md`. 도구와 버전(Node, pnpm, Expo, Foundry, 테스트 러너)은 `docs/wiki/conventions/code-style.md` "도구와 버전" (1a 2번에서 확정).

## 6. 분업
모듈 경계와 누가 무엇을 맡는지는 `docs/wiki/tech/_index.md`의 "모듈 지도"가 기준이다. 두 에이전트가 같은 파일을 동시에 고치지 않는다. `packages/shared` 변경은 한 에이전트가 맡고 나머지는 기다린다. 돈, 컨트랙트, LLM 도구, 전화 발신 변경은 만든 쪽이 아닌 에이전트가 리뷰한다. 여러 에이전트로 동시에 할 때의 레인, worktree, 합치기 규칙은 `docs/wiki/plan/roadmap.md` "여러 에이전트로 나눠 하기", 커밋 크기는 `docs/wiki/conventions/git-and-review.md` "커밋 나누기".

_최초 작성: 2026-11-30 (기획 세션, Claude 제안을 호재 님 요청으로 정리)_
