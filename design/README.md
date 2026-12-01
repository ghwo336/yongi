# design/

시안의 원본 사본. 보드와 `tokens.json`의 내용은 디자인 세션만 쓴다. 개발 에이전트는 내용을 고치지 않는다. 개발 에이전트는 파일을 옮기기만 한다: 구현과 대조가 끝난 보드 파일을 `_incoming/`에서 `screens/`로 옮기고(`git mv`, 내용 그대로), 다 옮긴 `_incoming/<날짜>/` 폴더를 지운다 (`../CLAUDE.md` 규칙 0, `../docs/wiki/design/process.md` 3절 6).

| 경로 | 무엇 |
| --- | --- |
| `_incoming/<날짜>/` | 디자인 세션이 넘긴 보드 묶음과 `INDEX.md`. 구현과 대조가 끝나면 개발 에이전트가 보드를 `screens/`로 옮긴다. 라우트 파일의 `// design:` 주석 날짜는 이 폴더 이름이다 (예: `2026-11-30b`) |
| `screens/` | 구현이 끝난 보드. 같은 이름이 있으면 덮어쓰지 않고 호재 님께 묻는다 |
| `tokens.json` | 색, 글자, 모양, 움직임 값의 원본. `packages/ui/src/tokens.ts`는 여기서 생성 |

보드 파일(`.dc.html`)은 캔버스 전용 마크업이다. 인라인 `style`이 값이고, 화면마다 무엇이 들어가는지는 `../docs/wiki/design/screens/` 화면 문서가 말한다.
