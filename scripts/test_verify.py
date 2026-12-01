"""scripts/verify.py 규칙 시험. 임시 git 저장소를 만들어 규칙 함수를 직접 부른다.
실행: pnpm test (python3 -I -m unittest discover -s scripts -p 'test_*.py')"""
from __future__ import annotations

import re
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


class R4Test(unittest.TestCase):
    def test_amount_number_fails(self) -> None:
        root = make_repo(
            {
                "a.ts": "type A = { amountAokrw: number };\n",
                "b.ts": "const x = Number(priceAokrw);\n",
                "c.ts": "const n = parseInt(balance, 10);\n",
                "d.ts": "const n = +amountText;\n",
            }
        )
        self.assertEqual(sorted(v[1] for v in verify.rule_r4(root)), ["a.ts", "b.ts", "c.ts", "d.ts"])

    def test_bigint_and_other_numbers_pass(self) -> None:
        root = make_repo(
            {
                "a.ts": "type A = { amountAokrw: bigint; expiresAtMs: number; doneCount: number };\n"
                "const total = amountAokrw + feeAokrw;\n",
            }
        )
        self.assertEqual(verify.rule_r4(root), [])

    def test_allow_marker(self) -> None:
        root = make_repo({"a.ts": "const n = Number(amountAokrw); // verify-allow: R4 로그용 근사값\n"})
        self.assertEqual(verify.rule_r4(root), [])


class R10Test(unittest.TestCase):
    def test_chain_values_outside_config_fail(self) -> None:
        chain_id = "45" + "0815"
        rpc = "https://rpc-testnet." + "maroo.io"
        addr = "0x" + "ab" * 20
        root = make_repo(
            {
                "apps/api/src/a.ts": "const id = " + chain_id + ";\n",
                "apps/app/src/b.ts": "const url = '" + rpc + "';\n",
                "apps/api/src/c.ts": "const to = '" + addr + "';\n",
                "apps/api/src/d.ts": "const cfg = { chainId: 1 };\n",
                "apps/api/.env.example": "RPC_URL=\n# " + rpc + "\n",
            }
        )
        found = verify.rule_r10(root)
        self.assertEqual(
            sorted(v[1] for v in found),
            ["apps/api/.env.example", "apps/api/src/a.ts", "apps/api/src/c.ts", "apps/api/src/d.ts", "apps/app/src/b.ts"],
        )

    def test_config_dir_and_generated_abi_are_exempt(self) -> None:
        chain_id = "45" + "0815"
        root = make_repo(
            {
                "packages/shared/src/config/chain.ts": "export const chainId = " + chain_id + ";\n",
                "packages/shared/src/abi/router.ts": "const a = '0x" + "ab" * 20 + "';\n",
            }
        )
        self.assertEqual(verify.rule_r10(root), [])

    def test_contracts_may_hold_addresses_but_not_chain_id_or_rpc(self) -> None:
        addr = "0x" + "ab" * 20
        chain_id = "45" + "0815"
        root = make_repo(
            {
                "contracts/test/A.t.sol.txt": "address a = " + addr + ";\n",
                "contracts/script/deploy.ts": "const to = '" + addr + "';\nconst id = " + chain_id + ";\n",
            }
        )
        found = verify.rule_r10(root)
        self.assertEqual([(v[1], v[2]) for v in found], [("contracts/script/deploy.ts", 2)])

    def test_allow_marker_needs_reason(self) -> None:
        addr = "0x" + "ab" * 20
        ok = make_repo({"a.ts": "// verify-allow: R10 시험용 가짜 주소\nconst a = '" + addr + "';\n"})
        self.assertEqual(verify.rule_r10(ok), [])
        bad = make_repo({"a.ts": "const a = '" + addr + "'; // verify-allow: R10\n"})
        self.assertEqual(len(verify.rule_r10(bad)), 1)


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


# ---------------------------------------------------------------- 서버 규칙 (api 레인: R2, R3, R9)
class R2Test(unittest.TestCase):
    def test_server_wallet_key_and_send_functions_fail(self) -> None:
        root = make_repo(
            {
                "apps/api/src/a.ts": "const acct = privateKeyToAccount(k);\n",
                "apps/api/src/b.ts": "await client.sendTransaction({ to, value });\n",
                "apps/api/src/c.ts": "const operatorPrivateKey = cfg.key;\n",
                "apps/api/src/d.ts": "const w = createWalletClient({ account });\n",
                "apps/api/src/e.ts": "await wallet.signMessage('x');\n",
            }
        )
        self.assertEqual(sorted(v[1] for v in verify.rule_r2(root)), ["apps/api/src/" + n + ".ts" for n in "abcde"])

    def test_reads_tests_and_other_folders_pass(self) -> None:
        root = make_repo(
            {
                "apps/api/src/read.ts": "const b = await client.getBalance({ address });\n",
                "apps/api/src/x.spec.ts": "privateKeyToAccount(k);\n",
                "packages/other/y.ts": "privateKeyToAccount(k);\n",
            }
        )
        self.assertEqual(verify.rule_r2(root), [])

    def test_allow_marker_with_reason_passes(self) -> None:
        ok = make_repo({"apps/api/src/m.ts": "// verify-allow: R2 중고 에스크로 운영자 키 (Y-17)\nconst k = privateKeyToAccount(op);\n"})
        self.assertEqual(verify.rule_r2(ok), [])
        no_reason = make_repo({"apps/api/src/m.ts": "// verify-allow: R2\nconst k = privateKeyToAccount(op);\n"})
        self.assertEqual(len(verify.rule_r2(no_reason)), 1)


class R3Test(unittest.TestCase):
    def test_tool_outside_allowlist_fails(self) -> None:
        root = make_repo({"apps/api/src/modules/agent/tools/x.ts": "export const t = { name: 'make_coffee', description: '' };\n"})
        found = verify.rule_r3(root)
        self.assertEqual(len(found), 1)
        self.assertIn("make_coffee", found[0][3])

    def test_allowed_names_pass(self) -> None:
        root = make_repo({"apps/api/src/modules/agent/tools/x.ts": "export const t = { name: 'draft_errand' };\nconst u = { name: \"get_limits\" };\n"})
        self.assertEqual(verify.rule_r3(root), [])

    def test_money_moving_tool_fails(self) -> None:
        root = make_repo({"apps/api/src/modules/agent/tools/x.ts": "const t = { name: 'send_payment' };\nconst u = { name: 'transfer_funds' };\n"})
        self.assertEqual(len(verify.rule_r3(root)), 2)

    def test_tool_names_file_checks_every_string(self) -> None:
        bad = make_repo({"apps/api/src/modules/agent/tools/tool-names.ts": "export const N = ['get_context', 'dial_phone'];\n"})
        self.assertEqual(len(verify.rule_r3(bad)), 1)
        good = make_repo({"apps/api/src/modules/agent/tools/tool-names.ts": "export const N = ['get_context', 'ask_user'];\n"})
        self.assertEqual(verify.rule_r3(good), [])

    def test_other_folders_and_tests_are_ignored(self) -> None:
        root = make_repo(
            {
                "apps/api/src/modules/agent/agent.service.ts": "const t = { name: 'make_coffee' };\n",
                "apps/api/src/modules/agent/tools/x.spec.ts": "const t = { name: 'make_coffee' };\n",
            }
        )
        self.assertEqual(verify.rule_r3(root), [])

    def test_allowlist_matches_the_repo_constant(self) -> None:
        """verify.py의 허용 목록과 코드 상수(tool-names.ts)가 같다."""
        repo = Path(verify.__file__).resolve().parent.parent
        text = (repo / "apps/api/src/modules/agent/tools/tool-names.ts").read_text(encoding="utf-8")
        names = set(re.findall(r'^\s*"([a-z_]+)",$', text, re.M))
        self.assertEqual(names, verify.R3_ALLOWED_TOOLS)


class R9Test(unittest.TestCase):
    def test_retry_in_payment_call_paths_fails(self) -> None:
        root = make_repo(
            {
                "apps/api/src/modules/payment/a.ts": "const r = await withRetry(() => pay());\n",
                "apps/api/src/modules/errand-actions/b.ts": "jobs.register('x', h, { retryLimit: 3 });\n",
                "apps/api/src/modules/calls/c.ts": "const delay = exponentialBackoff(n);\n",
            }
        )
        self.assertEqual(sorted(v[1] for v in verify.rule_r9(root)), [
            "apps/api/src/modules/calls/c.ts",
            "apps/api/src/modules/errand-actions/b.ts",
            "apps/api/src/modules/payment/a.ts",
        ])

    def test_other_modules_tests_and_marked_lines_pass(self) -> None:
        root = make_repo(
            {
                "apps/api/src/modules/jobs/jobs.service.ts": "const retryLimit = 5;\n",
                "apps/api/src/modules/payment/a.spec.ts": "it('retry', () => {});\n",
                "apps/api/src/modules/payment/b.ts": "// verify-allow: R9 응답을 못 받았을 때 같은 키로 한 번 다시 묻기\nconst retryAsk = once();\n",
            }
        )
        self.assertEqual(verify.rule_r9(root), [])

    def test_repo_api_tree_is_clean(self) -> None:
        """이 저장소의 apps/api 소스는 세 규칙을 지킨다."""
        repo = Path(verify.__file__).resolve().parent.parent
        self.assertEqual(verify.rule_r2(repo) + verify.rule_r3(repo) + verify.rule_r9(repo), [])


if __name__ == "__main__":
    unittest.main()
