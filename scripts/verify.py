#!/usr/bin/env python3
"""기계 게이트 `pnpm verify`. 규칙 목록: docs/wiki/conventions/dev-loop.md "기계 게이트".

사용: python3 -I scripts/verify.py [--only R0,R1] [--rules-only]
  --only        그 규칙만 본다 (check:dash는 R1, check:wiki는 R8)
  --rules-only  규칙만 보고 린트, 타입, 테스트는 건너뛴다

지금 있는 규칙: R0 R1 R4 R5 R8 R10, 그리고 L0(lint, typecheck), T0(test).
나머지(R2, R3, R9, D0, C12, T1)는 대상 폴더가 생기는 커밋에서 더한다.
예외 표식: 그 줄이나 윗줄에 `verify-allow: <규칙> <사유>` (사유 필수). R0은 예외를 받지 않는다.
Python 3.9에서 돈다.
"""
from __future__ import annotations

import json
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
SKIP_DIR_PARTS = {"node_modules", ".git", "out", "dist", "build", "cache", ".expo"}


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
    return bool(parts & SKIP_DIR_PARTS) or rel.rsplit("/", 1)[-1] in SKIP_NAMES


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
R4_PATTERNS = [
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
PUBLIC_ENV_SECRET = re.compile(
    r"EXPO_PUBLIC_[A-Z0-9_]*(?:SECRET|PRIVATE|PASSWORD|TOKEN|API_KEY|APP_KEY)"
)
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
            for pattern, message in SECRET_PATTERNS:
                if pattern.search(line):
                    found.append(("R5", rel, i + 1, message))
                    break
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
    (re.compile(r"\b450815\b"), "테스트넷 체인 ID"),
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
R10_SKIP_BASE = {"verify.py", "test_verify.py"}
# 컨트랙트 폴더(소스, 테스트, 배포 스크립트)는 0x 주소 모양을 다룬다. 체인 ID와 RPC 주소는 여기서도 안 된다.
R10_ADDRESS_SKIP_PREFIX = ("contracts/",)


def rule_r10(root: Path) -> List[Violation]:
    """체인 값 하드코딩: packages/shared/src/config 밖, .env* (CLAUDE.md 10).
    테스트 코드의 0x 주소 상수는 verify-allow R10 사유로 허용한다."""
    found: List[Violation] = []
    for rel in candidate_files(root):
        if skipped(rel) or rel.startswith(R10_SKIP_PREFIX) or rel.endswith(R10_SKIP_EXT):
            continue
        if rel.rsplit("/", 1)[-1] in R10_SKIP_BASE:
            continue
        text = read_text(root, rel)
        if text is None:
            continue
        lines = text.splitlines()
        for i, line in enumerate(lines):
            if allowed(lines, i, "R10"):
                continue
            for pattern, message in CHAIN_VALUE_PATTERNS:
                if message.startswith("체인 주소") and rel.startswith(R10_ADDRESS_SKIP_PREFIX):
                    continue
                if pattern.search(line):
                    found.append(("R10", rel, i + 1, message + " (packages/shared/src/config에만 둔다)"))
                    break
    return found


RULES: Dict[str, Callable[[Path], List[Violation]]] = {
    "R0": rule_r0,
    "R1": rule_r1,
    "R4": rule_r4,
    "R5": rule_r5,
    "R8": rule_r8,
    "R10": rule_r10,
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
    (re.compile(r"\b(?:sendTransaction|sendRawTransaction|signTransaction|signTypedData|signMessage|writeContract)\b"), "서버가 서명하거나 거래를 보낸다"),
    (re.compile(r"\bnew\s+Wallet\s*\(|\bWallet\.createRandom\b|\bfromMnemonic\b"), "ethers 지갑을 만든다"),
    (re.compile(r"[A-Za-z_]*[Pp]rivate_?[Kk]ey[A-Za-z_]*"), "개인 키 이름 (서버는 사용자 지갑 키도 대리 송금 키도 갖지 않는다)"),
]


def rule_r2(root: Path) -> List[Violation]:
    """서버 지갑 키, 서명, 전송 함수 (CLAUDE.md 2). 서버는 읽기만 한다 (Y-04). 중고 에스크로 운영자 키(Y-17, 단계 7)는
    그 줄에 `verify-allow: R2 사유`로만 허용한다."""
    found: List[Violation] = []
    for rel in api_source_files(root):
        text = read_text(root, rel)
        if text is None:
            continue
        lines = text.splitlines()
        for i, line in enumerate(lines):
            code = line.split("//", 1)[0]
            for pattern, message in R2_PATTERNS:
                if pattern.search(code) and not allowed(lines, i, "R2"):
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


R9_DIRS = ("apps/api/src/modules/payment/", "apps/api/src/modules/errand-actions/", "apps/api/src/modules/calls/")
R9_PATTERN = re.compile(r"[Rr]etr(?:y|ies)|[Bb]ackoff")


def rule_r9(root: Path) -> List[Violation]:
    """결제와 전화 발신은 자동 재시도하지 않는다 (CLAUDE.md 9). payment, errand-actions, calls 소스에 재시도, 백오프 코드가 없어야 한다.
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
            if R9_PATTERN.search(line.split("//", 1)[0]) and not allowed(lines, i, "R9"):
                found.append(("R9", rel, i + 1, "결제, 전화 경로에 재시도 코드 (사람이 다시 누를 때만 다시 시도한다)"))
    return found


RULES.update({"R2": rule_r2, "R3": rule_r3, "R9": rule_r9})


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


def run_gates(root: Path) -> List[Violation]:
    scripts = package_scripts(root)
    found: List[Violation] = []
    for rule, names in (("L0", ("lint", "typecheck")), ("T0", ("test",))):
        for name in names:
            if name in scripts:
                found.extend(run_step(root, rule, name))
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
