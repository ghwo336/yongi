#!/usr/bin/env python3
"""기계 게이트 `pnpm verify`. 규칙 목록: docs/wiki/conventions/dev-loop.md "기계 게이트".

사용: python3 -I scripts/verify.py [--only R0,R1] [--rules-only]
  --only        그 규칙만 본다 (check:dash는 R1, check:wiki는 R8)
  --rules-only  규칙만 보고 린트, 타입, 테스트는 건너뛴다

지금 있는 규칙: R0 R1 R4 R5 R8 R10, E1(예시 env 파일 5개), T1(변경한 소스에 시험이 같이 있나),
UI1(ui 부품의 색 코드, 글), D0(라우트 파일의 시안 주석), 그리고 L0(lint, typecheck), T0(test, contracts/가 있으면 contracts:test), A0(ABI 최신).
루트 package.json에 lint, typecheck, test가 없으면 실패한다.
T1 예외: 환경 변수 VERIFY_ALLOW_T1="<사유>" (사유를 출력에 남긴다).
C12(번호 목록 확인 없이 거는 호출)는 apps/call-bridge가 생겨 더했다.
예외 표식: 그 줄이나 윗줄에 `verify-allow: <규칙> <사유>` (사유 필수). R0은 예외를 받지 않는다.
Python 3.9에서 돈다.
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Callable, Dict, Iterable, List, Optional, Tuple

# (규칙, 경로, 줄 번호 또는 0, 메시지)
Violation = Tuple[str, str, int, str]

EM_DASH = chr(0x2014)
EN_DASH = chr(0x2013)
MAX_TEXT_BYTES = 1_000_000
SKIP_NAMES = {"pnpm-lock.yaml", "package-lock.json"}
# 어느 깊이에서든 건너뛰는 폴더 이름
SKIP_DIR_PARTS = {"node_modules", ".git", ".expo"}
# 알려진 위치의 빌드 산출물만 건너뛴다 (src/modules/cache 같은 소스 폴더는 본다)
SKIP_PATH_PATTERNS = (
    re.compile(r"^contracts/(out|cache|broadcast|lib)/"),
    re.compile(r"^(apps|packages)/[^/]+/(dist|build|out|\.expo)/"),
    re.compile(r"^(dist|build)/"),
)


def git(root: Path, *args: str) -> str:
    result = subprocess.run(
        ["git", *args], cwd=str(root), capture_output=True, text=True, check=False
    )
    if result.returncode != 0:
        raise RuntimeError("git " + " ".join(args) + " 실패: " + result.stderr.strip())
    return result.stdout


def indexed_files(root: Path) -> List[str]:
    """색인(스테이징 포함)에 있는 경로."""
    out = git(root, "ls-files", "-z")
    return [p for p in out.split("\0") if p]


def candidate_files(root: Path) -> List[str]:
    """색인에 있거나 아직 안 올렸지만 gitignore에 안 걸리는 경로 (있는 파일만)."""
    out = git(root, "ls-files", "-z", "--cached", "--others", "--exclude-standard")
    seen: List[str] = []
    for p in out.split("\0"):
        if not p or p in seen:
            continue
        if (root / p).is_file():
            seen.append(p)
    return seen


def read_text(root: Path, rel: str) -> Optional[str]:
    path = root / rel
    try:
        if path.stat().st_size > MAX_TEXT_BYTES:
            return None
        data = path.read_bytes()
    except OSError:
        return None
    if b"\0" in data[:8000]:
        return None
    return data.decode("utf-8", errors="replace")


def skipped(rel: str) -> bool:
    parts = set(rel.split("/"))
    if parts & SKIP_DIR_PARTS or rel.rsplit("/", 1)[-1] in SKIP_NAMES:
        return True
    return any(p.match(rel) for p in SKIP_PATH_PATTERNS)


def allowed(lines: List[str], index: int, rule: str) -> bool:
    """줄 index(0부터)나 윗줄에 `verify-allow: <rule> <사유>`가 있는가."""
    pattern = re.compile(r"verify-allow:\s*" + re.escape(rule) + r"\s+\S")
    if pattern.search(lines[index]):
        return True
    return index > 0 and bool(pattern.search(lines[index - 1]))


# ---------------------------------------------------------------- R0
def rule_r0(root: Path) -> List[Violation]:
    """git 색인에 docs/가 있으면 실패. 예외 표식을 받지 않는다 (CLAUDE.md -1)."""
    found: List[Violation] = []
    staged = [p for p in git(root, "diff", "--cached", "--name-only", "-z").split("\0") if p]
    for rel in sorted(set(indexed_files(root)) | set(staged)):
        if rel == "docs" or rel.startswith("docs/"):
            found.append(("R0", rel, 0, "docs/는 git에 넣지 않는다 (CLAUDE.md 절대 규칙 -1)"))
        if rel.endswith(("-E", "~", ".orig", ".bak")):
            found.append(("R0", rel, 0, "편집기, sed 백업 파일(-E, ~, .orig, .bak)은 git에 넣지 않는다"))
    gitignore = root / ".gitignore"
    text = gitignore.read_text(encoding="utf-8") if gitignore.is_file() else ""
    lines = [ln.strip() for ln in text.splitlines()]
    if "docs/" not in lines and "/docs" not in lines:
        found.append(("R0", ".gitignore", 0, ".gitignore에 docs/ 줄이 있어야 한다"))
    for ln in lines:
        if ln.startswith("!docs") or ln.startswith("!/docs"):
            found.append(("R0", ".gitignore", 0, "docs/ 예외(" + ln + ")를 만들지 않는다"))
    return found


# ---------------------------------------------------------------- R1
def rule_r1(root: Path) -> List[Violation]:
    """em dash, en dash."""
    found: List[Violation] = []
    for rel in candidate_files(root):
        if skipped(rel):
            continue
        text = read_text(root, rel)
        if text is None:
            continue
        lines = text.splitlines()
        for i, line in enumerate(lines):
            if (EM_DASH in line or EN_DASH in line) and not allowed(lines, i, "R1"):
                found.append(("R1", rel, i + 1, "em dash 또는 en dash"))
    return found


# ---------------------------------------------------------------- R4
AMOUNT_NAME = r"[A-Za-z0-9_]*(?:Aokrw|aokrw|[Aa]mount|[Bb]alance|[Pp]rice|[Ww]on)[A-Za-z0-9_]*"
# 이름 안의 금액 단어 (camelCase 단어 경계: reused, capture는 걸리지 않는다)
MONEY_WORD = (
    r"(?:(?<![A-Za-z0-9_])(?:aokrw|amount|price|limit|cap|balance|floor|used)"
    r"|(?:Aokrw|Amount|Price|Limit|Cap|Balance|Floor|Used))(?![a-z])"
)
MONEY_NAME = r"[A-Za-z0-9_]*" + MONEY_WORD + r"[A-Za-z0-9_]*"
R4_PATTERNS = [
    (re.compile(r"\bparseFloat\("), "parseFloat (부동소수점)"),
    (re.compile(r"(?<![0-9A-Za-z_.])1e\+?18(?![0-9A-Za-z_])"), "1e18 (부동소수점 금액 계산, bigint 10n ** 18n을 쓴다)"),
    (re.compile(r"(?<![0-9A-Za-z_])10\s*\*\*\s*18(?![0-9A-Za-z_])"), "10 ** 18 (number 거듭제곱, 10n ** 18n을 쓴다)"),
    (re.compile(r"\bMath\.pow\(\s*10\s*,\s*18\s*\)"), "Math.pow(10, 18)"),
    (re.compile(r"\b" + MONEY_NAME + r"\??\s*:\s*z\.number\("), "금액 이름에 z.number() (AokrwStringSchema를 쓴다)"),
    (
        re.compile(r"\b(?:Number|parseInt)\(\s*(?:[A-Za-z0-9_$]+\??\.)+" + MONEY_NAME + r"\b"),
        "금액 멤버에 Number, parseInt",
    ),
    (
        re.compile(r"\b" + AMOUNT_NAME + r"\??\s*:\s*number\b"),
        "금액 이름에 number 타입 (aokrw는 bigint)",
    ),
    (
        re.compile(r"\b(?:Number|parseInt|parseFloat)\(\s*" + AMOUNT_NAME),
        "금액에 Number, parseInt, parseFloat",
    ),
    (re.compile(r"\+\s*" + AMOUNT_NAME + r"\b(?!\s*[+(])"), "금액에 단항 +"),
]
R4_EXT = (".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs")


def rule_r4(root: Path) -> List[Violation]:
    """금액 number, 부동소수점 (CLAUDE.md 4). 이름으로 거르는 근사 검사다."""
    found: List[Violation] = []
    for rel in candidate_files(root):
        if skipped(rel) or not rel.endswith(R4_EXT):
            continue
        text = read_text(root, rel)
        if text is None:
            continue
        lines = text.splitlines()
        for i, line in enumerate(lines):
            code = line.split("//", 1)[0]
            for pattern, message in R4_PATTERNS:
                # 단항 +는 이항 덧셈과 구분이 어려워 줄 앞이나 구분자 뒤일 때만 본다
                if message == "금액에 단항 +":
                    if not re.search(r"(^|[=(,:?]\s*)\+\s*" + AMOUNT_NAME, code):
                        continue
                if pattern.search(code) and not allowed(lines, i, "R4"):
                    found.append(("R4", rel, i + 1, message))
                    break
    return found


# ---------------------------------------------------------------- R5
ENV_NAME = re.compile(r"^(\.env(\..*)?|.*\.env(\..*)?)$")
SECRET_PATTERNS = [
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"), "개인 키 블록"),
    (re.compile(r"\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}"), "API 키 모양 (sk-)"),
    (re.compile(r"\bAC[0-9a-f]{32}\b"), "Twilio 계정 SID 모양"),
    (re.compile(r"\bGOCSPX-[A-Za-z0-9_-]{20,}"), "구글 OAuth 시크릿 모양"),
    (re.compile(r"\bAKIA[0-9A-Z]{16}\b"), "AWS 키 모양"),
    (
        re.compile(r"(?:PRIVATE_KEY|SECRET|TOKEN)[A-Za-z0-9_]*['\"]?\s*[=:]\s*['\"]?(?:0x)?[0-9a-fA-F]{64}\b"),
        "32바이트 키를 비밀 이름에 대입",
    ),
]
# 줄 전체(주석 포함)에 건다. 이름에 비밀 낌새가 있는 EXPO_PUBLIC_*는 앱 번들에 실리므로 모두 막는다.
SECRET_LINE_PATTERNS = [
    (
        re.compile(r"(?i)(?:twilio|auth)[a-z0-9_ -]{0,20}token\W{0,6}[0-9a-f]{32}\b"),
        "Twilio 인증 토큰 모양 (32자리 16진수)",
    ),
]
# 64자리 16진수는 개인 키일 수 있다. 시험 파일의 해시 상수는 건너뛴다.
HEX64 = re.compile(r"(?<![0-9a-fA-F])(?:0x)?[0-9a-fA-F]{64}(?![0-9a-fA-F])")
TEST_PATH = re.compile(r"(\.test\.|\.spec\.|(^|/)(test|tests|__tests__|fixtures)/)")
# 배포 결과 파일의 정책 해시(공개값). JSON은 주석을 못 달아 verify-allow 대신 이 줄 모양만 건너뛴다.
DEPLOYMENT_JSON = re.compile(r"^packages/shared/src/config/deployments/[0-9]+\.[a-z]+\.json$")
POLICY_HASH_LINE = re.compile(r'^\s*"policyHash"\s*:\s*"0x[0-9a-fA-F]{64}"\s*,?\s*$')
PUBLIC_ENV_SECRET = re.compile(r"EXPO_PUBLIC_[A-Z0-9_]*(?:KEY|SECRET|TOKEN|PRIVATE|PASSWORD)")
ENV_ASSIGN = re.compile(r"^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$")


def is_example_env(base: str) -> bool:
    return base.endswith(".example") and bool(ENV_NAME.match(base[: -len(".example")] or base))


def rule_r5(root: Path) -> List[Violation]:
    """비밀 파일, 키 패턴, EXPO_PUBLIC_ 비밀, 예시 파일에 값."""
    found: List[Violation] = []
    for rel in indexed_files(root):
        base = rel.rsplit("/", 1)[-1]
        looks_env = base.startswith(".env") or ".env." in base or base.endswith(".env")
        if looks_env and not is_example_env(base):
            found.append(("R5", rel, 0, "비밀 파일을 git에 넣지 않는다 (예시 파일만 허용)"))
        if base.endswith((".pem", ".p8")) or base in ("google-services.json", "GoogleService-Info.plist"):
            found.append(("R5", rel, 0, "서명 키 또는 서비스 설정 파일"))
    for rel in candidate_files(root):
        if skipped(rel):
            continue
        base = rel.rsplit("/", 1)[-1]
        text = read_text(root, rel)
        if text is None:
            continue
        lines = text.splitlines()
        example = is_example_env(base)
        for i, line in enumerate(lines):
            if allowed(lines, i, "R5"):
                continue
            if example:
                m = ENV_ASSIGN.match(line)
                if m and not line.lstrip().startswith("#"):
                    value = re.split(r"\s+#", m.group(2), maxsplit=1)[0].strip()
                    if value:
                        found.append(("R5", rel, i + 1, m.group(1) + "에 값이 있다 (예시 파일은 빈 값만)"))
            if PUBLIC_ENV_SECRET.search(line):
                found.append(("R5", rel, i + 1, "EXPO_PUBLIC_ 이름에 비밀 낌새 (앱 번들은 공개값만)"))
            hit = False
            for pattern, message in SECRET_PATTERNS + SECRET_LINE_PATTERNS:
                if pattern.search(line):
                    found.append(("R5", rel, i + 1, message))
                    hit = True
                    break
            if DEPLOYMENT_JSON.match(rel) and POLICY_HASH_LINE.match(line):
                continue
            if not hit and HEX64.search(line) and (example or not TEST_PATH.search(rel)):
                found.append(("R5", rel, i + 1, "64자리 16진수 (개인 키 가능성). 시험 상수면 verify-allow: R5 사유"))
    return found


# ---------------------------------------------------------------- R8
def rule_r8(root: Path) -> List[Violation]:
    """위키 트리, 링크, 대시. docs/wiki가 있을 때만 (새 클론에는 없다)."""
    wiki = root / "docs" / "wiki"
    checker = root / "scripts" / "check-wiki.py"
    if not wiki.is_dir() or not checker.is_file():
        return []
    result = subprocess.run(
        [sys.executable, "-I", str(checker), "docs/wiki"],
        cwd=str(root),
        capture_output=True,
        text=True,
        check=False,
    )
    if result.returncode != 0:
        tail = (result.stdout + result.stderr).strip().splitlines()[-5:]
        return [("R8", "docs/wiki", 0, "위키 검사 실패: " + " | ".join(tail))]
    return []


# ---------------------------------------------------------------- R10
CHAIN_CONFIG_DIR = "packages/shared/src/config/"
CHAIN_VALUE_PATTERNS = [
    (re.compile(r"(?<![0-9A-Za-z_])450_?815n?(?![0-9A-Za-z_])"), "테스트넷 체인 ID"),
    (re.compile(r"(?<![0-9A-Za-z_])0x0*6e0ff(?![0-9A-Za-z_])", re.IGNORECASE), "테스트넷 체인 ID (16진수)"),
    (re.compile(r"(?<![0-9A-Za-z_])41_?001n?(?![0-9A-Za-z_])"), "메인넷 프리뷰 체인 ID (잠정, facts.md)"),
    (re.compile(r"https?://[A-Za-z0-9.-]*maroo\.io\b"), "마루 RPC 또는 탐색기 주소"),
    (re.compile(r"wss?://[A-Za-z0-9.-]*maroo\.io\b"), "마루 웹소켓 주소"),
    (re.compile(r"\b0x[0-9a-fA-F]{40}\b"), "체인 주소 (컨트랙트, 프리컴파일, 레지스트리)"),
    (re.compile(r"\bchain[_-]?id\s*[:=]\s*\d+", re.IGNORECASE), "체인 ID 숫자"),
]
R10_SKIP_EXT = (".md", ".sol")
R10_SKIP_PREFIX = (
    CHAIN_CONFIG_DIR,
    "design/",
    "packages/shared/src/abi/",  # 생성물
)
R10_SKIP_PATHS = {"scripts/verify.py", "scripts/test_verify.py"}
# 예시 env 파일에는 체인 값 이름 자체를 두지 않는다 (CLAUDE.md 10)
ENV_CHAIN_NAME = re.compile(
    r"(?<![A-Z0-9_])(?:[A-Z0-9_]*CHAIN_ID[A-Z0-9_]*|[A-Z0-9_]*RPC[A-Z0-9_]*"
    r"|(?!(?:EMAIL|MAIL|IP|MAC|HOST)_)[A-Z0-9_]*_ADDRESS[A-Z0-9_]*)\s*="
)
# 컨트랙트 폴더(소스, 테스트, 배포 스크립트)는 0x 주소 모양을 다룬다. 체인 ID와 RPC 주소는 여기서도 안 된다.
R10_ADDRESS_SKIP_PREFIX = ("contracts/",)


def rule_r10(root: Path) -> List[Violation]:
    """체인 값 하드코딩: packages/shared/src/config 밖, .env* (CLAUDE.md 10).
    테스트 코드의 0x 주소 상수는 verify-allow R10 사유로 허용한다."""
    found: List[Violation] = []
    for rel in candidate_files(root):
        if skipped(rel) or rel.startswith(R10_SKIP_PREFIX) or rel.endswith(R10_SKIP_EXT):
            continue
        if rel in R10_SKIP_PATHS:
            continue
        text = read_text(root, rel)
        if text is None:
            continue
        lines = text.splitlines()
        for i, line in enumerate(lines):
            if allowed(lines, i, "R10"):
                continue
            if is_example_env(rel.rsplit("/", 1)[-1]):
                code = line.lstrip().lstrip("#").strip()
                if ENV_CHAIN_NAME.search(code):
                    found.append(("R10", rel, i + 1, "예시 env에 체인 값 이름 (packages/shared/src/config에만 둔다)"))
                    continue
            for pattern, message in CHAIN_VALUE_PATTERNS:
                if message.startswith("체인 주소") and rel.startswith(R10_ADDRESS_SKIP_PREFIX):
                    continue
                if pattern.search(line):
                    found.append(("R10", rel, i + 1, message + " (packages/shared/src/config에만 둔다)"))
                    break
    return found


# ---------------------------------------------------------------- E1
EXAMPLE_ENV_FILES = (
    "apps/api/.env.example",
    "apps/api/pouchi.env.example",
    "apps/api/escrow.env.example",
    "apps/call-bridge/call.env.example",
    "apps/app/.env.example",
)


def rule_e1(root: Path) -> List[Violation]:
    """환경 변수 이름의 원본인 예시 파일 5개가 있어야 한다 (CLAUDE.md 5절)."""
    return [
        ("E1", rel, 0, "예시 env 파일이 없다")
        for rel in EXAMPLE_ENV_FILES
        if not (root / rel).is_file()
    ]


# ---------------------------------------------------------------- T1
T1_SOURCE = re.compile(r"^((?:packages|apps)/[^/]+)/src/.+\.(?:ts|tsx|js|jsx|mjs|cjs)$")
T1_TEST = re.compile(r"(\.test\.|\.spec\.|/__tests__/|/test/|/tests/)")


def rule_t1(root: Path) -> List[Violation]:
    """스테이징한 소스가 있는 패키지는 같은 패키지의 시험 파일도 스테이징해야 한다.
    스테이징한 것이 없으면 건너뛴다. 예외는 환경 변수 VERIFY_ALLOW_T1에 사유."""
    staged = [
        p
        for p in git(root, "diff", "--cached", "--name-only", "--diff-filter=ACMR", "-z").split("\0")
        if p
    ]
    sources: Dict[str, List[str]] = {}
    tested = set()
    for rel in staged:
        m = T1_SOURCE.match(rel)
        if not m:
            continue
        if T1_TEST.search(rel) or rel.endswith(".d.ts"):
            tested.add(m.group(1))
        else:
            sources.setdefault(m.group(1), []).append(rel)
    missing = {pkg: files for pkg, files in sources.items() if pkg not in tested}
    if not missing:
        return []
    reason = os.environ.get("VERIFY_ALLOW_T1", "").strip()
    if reason:
        print("  T1 예외 (VERIFY_ALLOW_T1): " + reason)
        return []
    return [
        ("T1", pkg, 0, "소스 " + str(len(files)) + "개를 바꿨는데 같은 패키지의 시험이 없다 (" + files[0] + " 등). 예외는 VERIFY_ALLOW_T1=\"<사유>\"")
        for pkg, files in sorted(missing.items())
    ]
# ======================================================== UI1 (레인 B: packages/ui 부품)
# docs/wiki/tech/app/ui/_index.md "반드시 지킬 규칙": 부품 안에 색 코드와 글을 직접 쓰지 않는다.
# 값은 tokens.ts에서, 글은 props로. 리드가 규칙 번호를 정하면 이름을 바꾼다.
UI_PART_PREFIX = "packages/ui/src/"
UI_PART_EXT = (".ts", ".tsx")
UI_EXEMPT_SUFFIX = (".stories.tsx", ".test.tsx", ".art.ts")
UI_EXEMPT_NAMES = {"tokens.ts", "stories.test.tsx", "jest.setup.ts"}
UI_EXEMPT_DIRS = ("packages/ui/src/testing/",)
UI_COLOR = re.compile(r"#[0-9A-Fa-f]{3,8}\b|\brgba?\(|\bhsla?\(")
UI_HANGUL = re.compile("[\uAC00-\uD7A3]")


def ui_code_part(line: str, in_block: bool) -> Tuple[str, bool]:
    """줄에서 주석을 빼고 남은 코드와, 블록 주석 안에 있는지를 돌려준다 (근사)."""
    text = line
    if in_block:
        end = text.find("*/")
        if end == -1:
            return "", True
        text = text[end + 2 :]
        in_block = False
    while True:
        start = text.find("/*")
        if start == -1:
            break
        end = text.find("*/", start + 2)
        if end == -1:
            return text[:start], True
        text = text[:start] + text[end + 2 :]
    slash = text.find("//")
    if slash != -1:
        text = text[:slash]
    return text, in_block


def rule_ui1(root: Path) -> List[Violation]:
    """ui 부품(스토리, 시험, 그림 에셋, tokens.ts 빼고)에 색 코드, 한글 글이 있으면 실패."""
    found: List[Violation] = []
    for rel in candidate_files(root):
        if not rel.startswith(UI_PART_PREFIX) or not rel.endswith(UI_PART_EXT):
            continue
        if rel.endswith(UI_EXEMPT_SUFFIX) or rel.startswith(UI_EXEMPT_DIRS):
            continue
        if rel.rsplit("/", 1)[-1] in UI_EXEMPT_NAMES or skipped(rel):
            continue
        text = read_text(root, rel)
        if text is None:
            continue
        lines = text.splitlines()
        in_block = False
        for i, line in enumerate(lines):
            code, in_block = ui_code_part(line, in_block)
            if allowed(lines, i, "UI1"):
                continue
            if UI_COLOR.search(code):
                found.append(("UI1", rel, i + 1, "부품 안 색 코드 (tokens.ts의 값을 쓴다)"))
            elif UI_HANGUL.search(code):
                found.append(("UI1", rel, i + 1, "부품 안 글 (글은 props로 받는다)"))
    return found


def rule_ui2(root: Path) -> List[Violation]:
    """packages/ui/src/tokens.ts가 design/tokens.json에서 생성한 것과 같은가 (gen_tokens.py --check와 같은 비교)."""
    source = root / "design" / "tokens.json"
    target = root / "packages" / "ui" / "src" / "tokens.ts"
    if not source.is_file() or not target.is_file():
        return []
    import importlib.util

    spec = importlib.util.spec_from_file_location("gen_tokens", Path(__file__).resolve().parent / "gen_tokens.py")
    assert spec is not None and spec.loader is not None
    gen_tokens = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(gen_tokens)
    expected = gen_tokens.render(json.loads(source.read_text(encoding="utf-8")))
    if target.read_text(encoding="utf-8") != expected:
        return [("UI2", "packages/ui/src/tokens.ts", 0, "tokens.json과 다르다. pnpm ui:tokens 를 돌린다")]
    return []


# ======================================================== D0 (레인 앱: 라우트 파일의 시안 주석)
# docs/wiki/design/process.md 5절: apps/app/app/** 라우트 파일마다 머리 주석 `// design: <Board>.dc.html <날짜>`가 있고
# 그 보드 파일이 design/_incoming/<날짜>/ 또는 design/screens/에 있어야 한다. `_layout.tsx`는 보드가 없는 틀 파일이라 예외.
# 경로를 적은 모양 `// design: design/_incoming/<날짜>/<Board>.dc.html`도 받는다.
D0_ROUTE_PREFIX = "apps/app/app/"
D0_ROUTE_EXT = (".ts", ".tsx")
D0_HEAD_LINES = 8
D0_COMMENT = re.compile(r"^\s*//\s*design:\s*(\S+)(?:\s+(\S+))?\s*$")


def d0_board_exists(root: Path, board: str, date: Optional[str]) -> bool:
    if board.startswith("design/"):
        return (root / board).is_file()
    candidates = [root / "design" / "screens" / board]
    if date:
        candidates.insert(0, root / "design" / "_incoming" / date / board)
    return any(c.is_file() for c in candidates)


def rule_d0(root: Path) -> List[Violation]:
    """라우트 파일의 `// design:` 머리 주석과 시안 파일 존재. `_layout.tsx`는 예외."""
    found: List[Violation] = []
    for rel in candidate_files(root):
        if not rel.startswith(D0_ROUTE_PREFIX) or not rel.endswith(D0_ROUTE_EXT) or skipped(rel):
            continue
        name = rel.rsplit("/", 1)[-1]
        if name == "_layout.tsx" or name.endswith((".test.ts", ".test.tsx")):
            continue
        text = read_text(root, rel)
        if text is None:
            continue
        head = text.splitlines()[:D0_HEAD_LINES]
        # 한 라우트가 보드 여럿을 맡을 수 있다 (예: Pick과 PickGate). 머리의 `// design:` 줄을 모두 본다.
        matches = [m for m in (D0_COMMENT.match(line) for line in head) if m]
        if not matches:
            found.append(("D0", rel, 0, "머리 주석 `// design: <Board>.dc.html <날짜>`가 없다 (_layout.tsx만 예외)"))
            continue
        for match in matches:
            board = match.group(1)
            if not board.endswith(".dc.html"):
                found.append(("D0", rel, 1, "시안 보드 이름은 `.dc.html` 파일이다: " + board))
            elif not d0_board_exists(root, board, match.group(2)):
                found.append(("D0", rel, 1, "시안 보드 파일이 없다: " + board + (" " + match.group(2) if match.group(2) else "")))
    return found


RULES: Dict[str, Callable[[Path], List[Violation]]] = {
    "E1": rule_e1,
    "T1": rule_t1,
    "R0": rule_r0,
    "R1": rule_r1,
    "R4": rule_r4,
    "R5": rule_r5,
    "R8": rule_r8,
    "R10": rule_r10,
    "UI1": rule_ui1,
    "UI2": rule_ui2,
    "D0": rule_d0,
}


# ---------------------------------------------------------------- 서버 규칙 (api 레인: R2, R3, R9)
# apps/api가 생겨 대상이 있는 규칙. 위 규칙들과 따로 두었다 (다른 레인이 같은 파일을 고쳐도 겹치지 않게).
API_SRC = "apps/api/src/"


def api_source_files(root: Path) -> List[str]:
    """apps/api/src의 시험이 아닌 소스."""
    out: List[str] = []
    for rel in candidate_files(root):
        if skipped(rel) or not rel.startswith(API_SRC) or not rel.endswith((".ts", ".tsx", ".js", ".mjs")):
            continue
        if rel.endswith((".spec.ts", ".test.ts")):
            continue
        out.append(rel)
    return out


R2_PATTERNS = [
    (re.compile(r"\b(?:privateKeyToAccount|generatePrivateKey|mnemonicToAccount|createWalletClient)\b"), "서버가 지갑 키, 지갑 클라이언트를 만든다"),
    (re.compile(r"\b(?:sendTransaction|sendRawTransaction|signTransaction|signTypedData|signMessage|writeContract|signAuthorization|sendUserOperation|signUserOperation|toAccount)\b|\beth_sendRawTransaction\b"), "서버가 서명하거나 거래를 보낸다"),
    (re.compile(r"""(?:from\s+|import\s*\(?\s*|require\s*\(\s*)["']viem/accounts["']"""), "viem/accounts는 서명 키를 다루는 곳이다 (서버는 읽기만, 허용은 그 줄에 verify-allow: R2 사유)"),
    (re.compile(r"\bnew\s+Wallet\s*\(|\bWallet\.createRandom\b|\bfromMnemonic\b"), "ethers 지갑을 만든다"),
    (re.compile(r"[A-Za-z_]*[Pp]rivate_?[Kk]ey[A-Za-z_]*"), "개인 키 이름 (서버는 사용자 지갑 키도 대리 송금 키도 갖지 않는다)"),
    (re.compile(r"""(?:from\s+|import\s*\(?\s*|require\s*\(\s*)["']@noble/(?:curves|secp256k1)[^"']*["']"""), "@noble 곡선 라이브러리로 직접 서명할 수 있다 (서버는 서명하지 않는다)"),
    (re.compile(r"\b(?:secp256k1|schnorr)\s*\.\s*(?:sign|signAsync)\b|\bsecp256k1\b[^\n]{0,40}\.sign\b"), "secp256k1 서명 호출 (서버는 서명하지 않는다)"),
]


# `verify-allow: R2`를 받아 주는 파일. 서버가 서명하는 곳은 이 둘뿐이고(목 가게 환불 서명, 중고 에스크로 운영자),
# 설정 파일 둘은 에스크로 운영자 키의 환경 변수 이름이 개인 키 이름 검사에 걸려서 이름만 허용한다.
R2_ALLOW_PATHS = frozenset(
    {
        "apps/api/src/modules/market/escrow-operator.ts",
        "apps/api/src/modules/mocks/refund-sender.ts",
        "apps/api/src/config/env.ts",
        "apps/api/src/config/config.ts",
    }
)


# R2가 보는 소스: 앱과 패키지의 src (시험 제외). 사람이 손으로 도는 운영 스크립트 패키지는 서버가 아니라서 뺀다 (키를 터미널 입력으로만 받는다).
R2_SOURCE = re.compile(r"^(?:apps|packages)/[^/]+/src/.+\.(?:ts|tsx|js|jsx|mjs|cjs)$")
R2_EXEMPT_PREFIXES = ("packages/chain-ops/",)


def strip_line_comment(line: str) -> str:
    """한 줄에서 `//` 주석을 뗀다. 따옴표 안의 `//`(http://)는 주석이 아니다."""
    quote = ""
    i = 0
    while i < len(line):
        ch = line[i]
        if quote:
            if ch == "\\":
                i += 2
                continue
            if ch == quote:
                quote = ""
        elif ch in ("'", '"', "`"):
            quote = ch
        elif ch == "/" and line[i : i + 2] == "//":
            return line[:i]
        i += 1
    return line


def r2_source_files(root: Path) -> List[str]:
    out: List[str] = []
    for rel in candidate_files(root):
        if skipped(rel) or not R2_SOURCE.match(rel) or rel.startswith(R2_EXEMPT_PREFIXES):
            continue
        if rel.endswith((".spec.ts", ".test.ts", ".spec.tsx", ".test.tsx")) or "/__tests__/" in rel:
            continue
        out.append(rel)
    return out


def rule_r2(root: Path) -> List[Violation]:
    """서버 지갑 키, 서명, 전송 함수 (CLAUDE.md 2). 서버는 읽기만 한다 (Y-04). 중고 에스크로 운영자 키(Y-17, 단계 7)와
    목 가게 환불 서명은 그 줄에 `verify-allow: R2 사유`로 허용하되, 표시는 R2_ALLOW_PATHS의 파일에서만 받아 준다."""
    found: List[Violation] = []
    for rel in r2_source_files(root):
        text = read_text(root, rel)
        if text is None:
            continue
        lines = text.splitlines()
        for i, line in enumerate(lines):
            code = strip_line_comment(line)
            for pattern, message in R2_PATTERNS:
                if pattern.search(code) and not (rel in R2_ALLOW_PATHS and allowed(lines, i, "R2")):
                    found.append(("R2", rel, i + 1, message))
                    break
    return found


# agent-runtime.md "도구 허용 목록"의 도구 이름. 새 도구는 결정 기록과 리뷰가 필요하고 이 목록도 같은 작업에서 고친다.
R3_ALLOWED_TOOLS = {
    "get_context",
    "get_limits",
    "list_errands",
    "search_services",
    "get_offer",
    "read_calendar",
    "ask_user",
    "draft_errand",
    "draft_call",
    "propose_limit_change",
    "propose_cancel",
    # Y-24 (2026-12-02): 구독과 중고
    "draft_subscription",
    "cancel_subscription_card",
    "draft_listing",
    "draft_want",
    # 2026-12-11b DR-112: 중고 내리기 확인 카드만 (사용자 말의 차례만). 내리기는 사용자가 누른 뒤 앱이 한다, 돈 없음
    "market_takedown_card",
    "peer_answer",
    # 2026-12-09: 판매자 용이가 판매자에게 묻기(용이끼리 차례만). 글만 쓴다. 판매자의 답은 도구가 아니라 replyTo로 서버가 전한다 (DR-102)
    "peer_ask_owner",
    # Y-41 (2026-12-10): 용이끼리 흥정 (용이끼리 차례만). 값을 서버 규칙으로 검사해 적을 뿐, 돈, 전화, 결제 카드를 움직이지 않는다
    "peer_offer",
    "peer_accept",
    "peer_walk_away",
    # Y-33 (2026-12-08): 쓰기 확인 카드만 띄운다 (쓰기 실행 도구는 목록에 없다)
    "propose_write",
}
R3_FORBIDDEN_WORDS = re.compile(r"(?:^|_)(?:transfer|send|pay|payment|withdraw|dial|call_phone|hangup|unpause|enable|shell|fetch|file|exec)(?:_|$)")
R3_TOOLS_DIR = "apps/api/src/modules/agent/tools/"
R3_NAME_FIELD = re.compile(r"""\bname\s*:\s*["']([A-Za-z0-9_]+)["']""")
R3_ANY_STRING = re.compile(r"""["']([a-z][a-z0-9_]+)["']""")


def rule_r3(root: Path) -> List[Violation]:
    """LLM 도구 허용 목록 (CLAUDE.md 3). `modules/agent/tools/` 안의 도구 이름은 허용 목록 안이어야 하고,
    돈을 옮기거나 전화를 직접 거는 낌새의 이름은 안 된다. 이름이 모인 `tool-names.ts`는 문자열을 모두 본다."""
    found: List[Violation] = []
    for rel in api_source_files(root):
        if not rel.startswith(R3_TOOLS_DIR):
            continue
        text = read_text(root, rel)
        if text is None:
            continue
        pattern = R3_ANY_STRING if rel.endswith("tool-names.ts") else R3_NAME_FIELD
        lines = text.splitlines()
        for i, line in enumerate(lines):
            if allowed(lines, i, "R3"):
                continue
            for name in pattern.findall(line.split("//", 1)[0]):
                if name not in R3_ALLOWED_TOOLS:
                    found.append(("R3", rel, i + 1, "허용 목록에 없는 도구: " + name))
                elif R3_FORBIDDEN_WORDS.search(name):
                    found.append(("R3", rel, i + 1, "돈, 전화를 직접 다루는 낌새의 도구 이름: " + name))
    return found


R9_DIRS = tuple(
    "apps/api/src/modules/" + name + "/" for name in ("payment", "errand-actions", "calls", "agents", "perms", "pouchi")
)
R9_ZERO = re.compile(r"retryLimit\s*[:=]\s*0\b")
R9_PATTERN = re.compile(r"[Rr]etr(?:y|ies)|[Bb]ackoff")


def rule_r9(root: Path) -> List[Violation]:
    """결제와 전화 발신은 자동 재시도하지 않는다 (CLAUDE.md 9). payment, errand-actions, calls, agents, perms, pouchi 소스에
    재시도, 백오프 코드가 없어야 한다 (retryLimit 0은 허용, 0보다 큰 값과 재시도 이름은 실패).
    예외(응답을 네트워크 오류로 못 받았을 때 같은 키로 한 번 다시 묻기)는 그 줄에 `verify-allow: R9 사유`."""
    found: List[Violation] = []
    for rel in api_source_files(root):
        if not rel.startswith(R9_DIRS):
            continue
        text = read_text(root, rel)
        if text is None:
            continue
        lines = text.splitlines()
        for i, line in enumerate(lines):
            code = R9_ZERO.sub("", line.split("//", 1)[0])  # retryLimit 0은 규칙을 지키는 표현이다
            if R9_PATTERN.search(code) and not allowed(lines, i, "R9"):
                found.append(("R9", rel, i + 1, "결제, 전화 경로에 재시도 코드 (사람이 다시 누를 때만 다시 시도한다)"))
    return found


RULES.update({"R2": rule_r2, "R3": rule_r3, "R9": rule_r9})


# ---------------------------------------------------------------- 전화 브리지 규칙 (call-bridge 레인: C12)
# apps/call-bridge가 생겨 대상이 있는 규칙. 위 블록들과 따로 두었다 (다른 레인이 같은 파일을 고쳐도 겹치지 않게).
BRIDGE_SRC = "apps/call-bridge/src/"
# 거는 호출: 첫 전화(dial, originate, makeCall, calls.create), 넘기기 두 번째 다리(handoff, conference, participants.create)
C12_SITE = re.compile(
    r"\.(?:dial|originate|makeCall|handoff)\s*\("
    r"|\bcalls\s*\.\s*create\s*\("
    r"|\.participants\s*\.\s*create\s*\("
    r"|\.conferences?\s*(?:\(|\.)"
    r"|\bconferences?\s*\("
    # calls를 변수나 구조 분해로 옮겨 쥐는 모양 (별칭으로 calls.create를 부르는 길)
    r"|=\s*[\w$.]*\.calls\s*(?=[;,)\n])"
    r"|\bcalls\s*\[\s*(?=[\"'])"
)
C12_CHECK = re.compile(r"\bassertNumberAllowed\s*\(\s*([^,()]+?)\s*,")
C12_NOT_FUNCTION_HEAD = re.compile(r"^(?:else\s+)?(?:if|for|while|switch|catch|with|try|do)\b")


def strip_ts_comments_and_strings(text: str) -> str:
    """주석(//, /* */, JSDoc)과 문자열 안 글자를 같은 길이의 공백으로 바꾼다 (줄바꿈과 위치는 그대로)."""
    out: List[str] = []
    i, n = 0, len(text)
    while i < n:
        c = text[i]
        nxt = text[i + 1] if i + 1 < n else ""
        if c == "/" and nxt == "/":
            while i < n and text[i] != "\n":
                out.append(" ")
                i += 1
        elif c == "/" and nxt == "*":
            while i < n and not (text[i] == "*" and i + 1 < n and text[i + 1] == "/"):
                out.append("\n" if text[i] == "\n" else " ")
                i += 1
            out.append("  ")
            i += 2
        elif c in "\"'`":
            quote = c
            out.append(c)
            i += 1
            while i < n and text[i] != quote:
                if text[i] == "\\" and i + 1 < n:
                    out.append("  ")
                    i += 2
                    continue
                out.append("\n" if text[i] == "\n" else " ")
                i += 1
            out.append(quote)
            i += 1
        else:
            out.append(c)
            i += 1
    return "".join(out)


def function_ids(code: str) -> List[int]:
    """code의 글자마다 그 자리를 감싸는 가장 가까운 함수 본문의 번호 (함수 밖은 -1)."""
    ids = [-1] * len(code)
    stack: List[Tuple[bool, int]] = []  # (함수 본문인가, 번호)
    counter = 0
    boundary = 0
    for i, ch in enumerate(code):
        if ch == "{":
            head = code[boundary:i].strip()
            is_fn = bool(
                re.search(r"=>\s*$", head)
                or re.search(r"\bfunction\b", head)
                or (re.search(r"\)\s*(?::[^;{}=]*)?$", head) and not C12_NOT_FUNCTION_HEAD.match(head))
            )
            fid = -1
            if is_fn:
                counter += 1
                fid = counter
            stack.append((is_fn, fid))
            boundary = i + 1
        elif ch == "}":
            if stack:
                stack.pop()
            boundary = i + 1
        elif ch == ";":
            boundary = i + 1
        current = -1
        for is_fn, fid in reversed(stack):
            if is_fn:
                current = fid
                break
        ids[i] = current
    return ids


def call_args(code: str, start: int) -> str:
    """start 뒤 첫 여는 괄호의 짝까지의 글 (괄호가 없으면 빈 글)."""
    open_at = code.find("(", start)
    if open_at < 0 or code[start:open_at].strip(" \t\n.") not in ("", "dial", "originate", "makeCall", "handoff", "calls", "create", "participants", "conference", "conferences"):
        return ""
    depth = 0
    for i in range(open_at, len(code)):
        if code[i] == "(":
            depth += 1
        elif code[i] == ")":
            depth -= 1
            if depth == 0:
                return code[open_at + 1 : i]
    return code[open_at + 1 :]


def c12_expr(expr: str) -> str:
    return re.sub(r"^this\.", "", expr.strip())


def c12_in_args(expr: str, args: str) -> bool:
    return bool(re.search(r"(?<![\w$.])(?:this\.)?" + re.escape(c12_expr(expr)) + r"(?![\w$])", args))


def rule_c12(root: Path) -> List[Violation]:
    """번호 목록 확인 없이 거는 호출 (CLAUDE.md 12, demo-twilio.md "하지 말 것"). apps/call-bridge/src의 시험이 아닌 소스에서
    첫 전화(dial, originate, makeCall, calls.create, calls를 옮겨 쥔 별칭)와 넘기기 두 번째 다리(handoff, conference, participants.create)를 부르면,
    같은 함수 안 윗자리에서 그 호출의 인자에 들어간 번호 식별자를 `assertNumberAllowed(<그 식별자>, ...)`로 먼저 확인해야 한다.
    주석(블록, JSDoc 포함)과 문자열 안의 글은 보지 않는다. 예외는 그 줄이나 윗줄에 `verify-allow: C12 사유`."""
    found: List[Violation] = []
    for rel in candidate_files(root):
        if skipped(rel) or not rel.startswith(BRIDGE_SRC) or not rel.endswith((".ts", ".tsx", ".js", ".mjs")):
            continue
        if rel.endswith((".spec.ts", ".test.ts")):
            continue
        text = read_text(root, rel)
        if text is None:
            continue
        code = strip_ts_comments_and_strings(text)
        ids = function_ids(code)
        checks = [(m.start(), ids[m.start()], m.group(1)) for m in C12_CHECK.finditer(code)]
        raw_lines = text.splitlines()
        reported = set()
        for m in C12_SITE.finditer(code):
            line_no = code.count("\n", 0, m.start())
            if line_no in reported:
                continue
            if allowed(raw_lines, line_no, "C12"):
                continue
            args = call_args(code, m.start())
            fid = ids[m.start()]
            ok = any(pos < m.start() and cfid == fid and c12_in_args(expr, args) for pos, cfid, expr in checks)
            if not ok:
                reported.add(line_no)
                found.append(("C12", rel, line_no + 1, "같은 함수 안에서 그 번호를 assertNumberAllowed로 먼저 확인하지 않고 거는 호출"))
    return found


RULES.update({"C12": rule_c12})


# ---------------------------------------------------------------- 대화 사진 규칙 (P1, Y-35)
# 사진은 사용자 말의 차례 모델 입력에만 간다 (product/photos.md "모델에 보내는 것"). 용이끼리 이야기, 통화, 웹 샌드박스, 노트 편집 작업에는 넘기지 않는다.
# 정적 검사 둘: (1) 모델 입력의 그림(LlmImage, 사진 읽기, `images:` 칸)은 허용된 소스 파일에만 있다. (2) 노트 편집 작업의 입력 만들기에는 사진이 없다.
P1_IMAGE_ALLOWED = frozenset(
    {
        "apps/api/src/modules/agent/llm/llm-provider.ts",
        "apps/api/src/modules/agent/llm/openai-llm.provider.ts",
        "apps/api/src/modules/agent/agent.service.ts",
        "apps/api/src/modules/chat/chat.service.ts",
        "apps/api/src/modules/chat/chat-photos.service.ts",
    }
)
P1_IMAGE_USE = re.compile(r"\bLlmImage\b|\bimagesFor\b|\bimages\s*[:?]|\.images\b|\bimage_url\b")
# 노트(기억) 편집 작업의 소스: 경로나 파일 이름에 note, memory가 든 서버 소스 (도구 폴더의 읽기 도구는 해당 없음)
P1_NOTE_SOURCE = re.compile(r"(?:^|/)(?:notes?|memory|memories)(?:/|[-.])|(?:note|memory)[-_]?(?:edit|editor|update|writer|job)", re.IGNORECASE)
P1_PHOTO_WORD = re.compile(r"photo|image|LlmImage|chat_photos|ChatPhoto|사진", re.IGNORECASE)


def rule_p1(root: Path) -> List[Violation]:
    """사진이 모델 입력에 들어가는 길을 허용 파일 다섯으로 가두고, 노트 편집 작업 입력에는 사진이 없다 (Y-35, Y-30).
    예외는 그 줄에 `verify-allow: P1 사유`."""
    found: List[Violation] = []
    for rel in api_source_files(root):
        text = read_text(root, rel)
        if text is None:
            continue
        lines = text.splitlines()
        note_source = bool(P1_NOTE_SOURCE.search(rel))
        for i, line in enumerate(lines):
            code = strip_line_comment(line)
            if allowed(lines, i, "P1"):
                continue
            if rel not in P1_IMAGE_ALLOWED and P1_IMAGE_USE.search(code):
                found.append(("P1", rel, i + 1, "모델 입력의 그림은 허용된 파일에서만 다룬다 (용이끼리, 통화, 웹 샌드박스, 노트 편집에는 사진을 넘기지 않는다, Y-35)"))
            elif note_source and P1_PHOTO_WORD.search(code):
                found.append(("P1", rel, i + 1, "노트 편집 작업의 입력에 사진이 있다 (사진과 사진에서 읽은 글은 노트에 남기지 않는다, Y-35, Y-30)"))
    return found


RULES.update({"P1": rule_p1})


# ---------------------------------------------------------------- 게이트 (L0, T0)
def package_scripts(root: Path) -> Dict[str, str]:
    pkg = root / "package.json"
    if not pkg.is_file():
        return {}
    data = json.loads(pkg.read_text(encoding="utf-8"))
    return dict(data.get("scripts", {}))


def run_step(root: Path, rule: str, script: str) -> List[Violation]:
    print("  " + rule + ": pnpm run " + script, flush=True)
    result = subprocess.run(["pnpm", "run", script], cwd=str(root), check=False)
    if result.returncode != 0:
        return [(rule, "package.json", 0, "pnpm run " + script + " 실패")]
    return []


def missing_scripts(scripts: Dict[str, str]) -> List[Violation]:
    return [
        ("L0" if name != "test" else "T0", "package.json", 0, "루트 scripts에 " + name + "이 없다")
        for name in ("lint", "typecheck", "test")
        if name not in scripts
    ]


def run_gates(root: Path) -> List[Violation]:
    scripts = package_scripts(root)
    found: List[Violation] = []
    for rule, names in (("L0", ("lint", "typecheck")), ("T0", ("test",))):
        for name in names:
            if name in scripts:
                found.extend(run_step(root, rule, name))
    found.extend(missing_scripts(scripts))
    found.extend(run_contract_gates(root))
    return found


# ---------------------------------------------------------------- 컨트랙트 게이트 (T0 contracts)
def run_contract_gates(root: Path) -> List[Violation]:
    """contracts/가 있으면 forge test (T0), ABI 생성물이 최신인지 (A0). 다른 레인이 건드리지 않는 자리."""
    if not (root / "contracts" / "foundry.toml").is_file():
        return []
    scripts = package_scripts(root)
    found: List[Violation] = []
    if "contracts:test" in scripts:
        found.extend(run_step(root, "T0", "contracts:test"))
    if "contracts:abi:check" in scripts:
        found.extend(run_step(root, "A0", "contracts:abi:check"))
    return found


def run_rules(root: Path, only: Optional[Iterable[str]] = None) -> List[Violation]:
    names = list(only) if only else list(RULES)
    found: List[Violation] = []
    for name in names:
        if name not in RULES:
            raise SystemExit("모르는 규칙: " + name)
        found.extend(RULES[name](root))
    return found


def main(argv: List[str]) -> int:
    root = Path(__file__).resolve().parent.parent
    only: Optional[List[str]] = None
    rules_only = False
    args = list(argv)
    while args:
        arg = args.pop(0)
        if arg == "--only" and args:
            only = [s for s in args.pop(0).split(",") if s]
        elif arg == "--rules-only":
            rules_only = True
        else:
            raise SystemExit("모르는 옵션: " + arg)
    violations = run_rules(root, only)
    if only is None and not rules_only:
        # 규칙이 먼저 실패해도 린트, 타입, 테스트 결과까지 같이 보여 준다
        violations.extend(run_gates(root))
    for rule, path, line, message in violations:
        where = path + (":" + str(line) if line else "")
        print(rule + " " + where + " " + message)
    count = len(violations)
    print("verify: 오류 " + str(count))
    return 1 if count else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
