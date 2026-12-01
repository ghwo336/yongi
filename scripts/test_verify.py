"""scripts/verify.py 규칙 시험. 임시 git 저장소를 만들어 규칙 함수를 직접 부른다.
실행: pnpm test (python3 -I -m unittest discover -s scripts -p 'test_*.py')"""
from __future__ import annotations

import subprocess
import tempfile
import unittest
from pathlib import Path
from typing import Dict, List

import verify

EM = chr(0x2014)
EN = chr(0x2013)


def make_repo(files: Dict[str, str]) -> Path:
    root = Path(tempfile.mkdtemp(prefix="verify-test-"))
    subprocess.run(["git", "init", "-q", "-b", "main"], cwd=str(root), check=True)
    for rel, content in files.items():
        path = root / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(content, encoding="utf-8")
    return root


def stage(root: Path, *paths: str, force: bool = False) -> None:
    cmd: List[str] = ["git", "add"] + (["-f"] if force else []) + list(paths)
    subprocess.run(cmd, cwd=str(root), check=True)


class R0Test(unittest.TestCase):
    def test_clean_repo_passes(self) -> None:
        root = make_repo({".gitignore": "docs/\n", "a.txt": "x\n"})
        stage(root, ".gitignore", "a.txt")
        self.assertEqual(verify.rule_r0(root), [])

    def test_staged_docs_file_fails(self) -> None:
        root = make_repo({".gitignore": "docs/\n", "docs/wiki/a.md": "x\n"})
        stage(root, ".gitignore")
        stage(root, "docs/wiki/a.md", force=True)
        found = verify.rule_r0(root)
        self.assertEqual([v[0] for v in found], ["R0"])
        self.assertEqual(found[0][1], "docs/wiki/a.md")

    def test_docs_exception_in_gitignore_fails(self) -> None:
        root = make_repo({".gitignore": "docs/\n!docs/decisions.md\n"})
        stage(root, ".gitignore")
        self.assertTrue(any("예외" in v[3] for v in verify.rule_r0(root)))

    def test_missing_docs_ignore_line_fails(self) -> None:
        root = make_repo({".gitignore": "node_modules/\n"})
        stage(root, ".gitignore")
        self.assertEqual(len(verify.rule_r0(root)), 1)

    def test_allow_marker_is_not_honored(self) -> None:
        root = make_repo({".gitignore": "docs/\n", "docs/a.md": "verify-allow: R0 사유\n"})
        stage(root, ".gitignore")
        stage(root, "docs/a.md", force=True)
        self.assertEqual(len(verify.rule_r0(root)), 1)


class R1Test(unittest.TestCase):
    def test_dashes_fail(self) -> None:
        root = make_repo({"a.ts": "// 가" + EM + "나\n", "b.ts": "const s = '1" + EN + "2';\n"})
        found = verify.rule_r1(root)
        self.assertEqual(sorted(v[1] for v in found), ["a.ts", "b.ts"])

    def test_allow_marker_needs_reason(self) -> None:
        with_reason = make_repo({"a.ts": "// verify-allow: R1 인용문\nconst s = '" + EM + "';\n"})
        self.assertEqual(verify.rule_r1(with_reason), [])
        without = make_repo({"a.ts": "// verify-allow: R1\nconst s = '" + EM + "';\n"})
        self.assertEqual(len(verify.rule_r1(without)), 1)

    def test_clean_passes(self) -> None:
        root = make_repo({"a.ts": "// 마침표, 쉼표, 콜론으로 끊는다\n"})
        self.assertEqual(verify.rule_r1(root), [])


class R5Test(unittest.TestCase):
    def test_empty_example_passes(self) -> None:
        root = make_repo({"apps/api/.env.example": "# [필수] 주석\nDATABASE_URL=\nWORKER= # 선택\n"})
        stage(root, "apps/api/.env.example")
        self.assertEqual(verify.rule_r5(root), [])

    def test_value_in_example_fails(self) -> None:
        root = make_repo({"apps/api/.env.example": "DATABASE_URL=postgres://u:p@h/db\n"})
        stage(root, "apps/api/.env.example")
        found = verify.rule_r5(root)
        self.assertEqual(len(found), 1)
        self.assertIn("DATABASE_URL", found[0][3])

    def test_value_in_named_example_fails(self) -> None:
        root = make_repo({"apps/call-bridge/call.env.example": "TWILIO_AUTH_TOKEN=abc\n"})
        stage(root, "apps/call-bridge/call.env.example")
        self.assertEqual(len(verify.rule_r5(root)), 1)

    def test_real_env_file_tracked_fails(self) -> None:
        root = make_repo({"apps/api/.env": "A=\n", "apps/api/.env.pouchi": "B=\n"})
        stage(root, "apps/api/.env", "apps/api/.env.pouchi", force=True)
        self.assertEqual(len(verify.rule_r5(root)), 2)

    def test_key_patterns_fail(self) -> None:
        pem = "-----BEGIN " + "PRIVATE KEY-----"
        sk = "sk-" + "a" * 40
        sid = "AC" + "0" * 32
        root = make_repo({"a.ts": pem + "\n", "b.ts": "const k = '" + sk + "';\n", "c.ts": "x = '" + sid + "'\n"})
        self.assertEqual(sorted(v[1] for v in verify.rule_r5(root)), ["a.ts", "b.ts", "c.ts"])

    def test_expo_public_secret_fails(self) -> None:
        root = make_repo({"apps/app/.env.example": "EXPO_PUBLIC_API_URL=\nEXPO_PUBLIC_" + "API_KEY=\n"})
        stage(root, "apps/app/.env.example")
        found = verify.rule_r5(root)
        self.assertEqual(len(found), 1)
        self.assertEqual(found[0][2], 2)

    def test_repo_example_files_are_empty(self) -> None:
        """이 저장소의 실제 예시 파일에 값이 없다."""
        repo = Path(verify.__file__).resolve().parent.parent
        found = [v for v in verify.rule_r5(repo) if v[1].endswith(".example")]
        self.assertEqual(found, [])


class R8Test(unittest.TestCase):
    def test_skipped_without_wiki(self) -> None:
        root = make_repo({"a.txt": "x\n"})
        self.assertEqual(verify.rule_r8(root), [])


if __name__ == "__main__":
    unittest.main()
