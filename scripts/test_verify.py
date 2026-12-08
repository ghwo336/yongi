"""scripts/verify.py 규칙 시험. 임시 git 저장소를 만들어 규칙 함수를 직접 부른다.
실행: pnpm test (python3 -I -m unittest discover -s scripts -p 'test_*.py')"""
from __future__ import annotations

import os
import json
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


class SkippedTest(unittest.TestCase):
    def test_source_folder_named_cache_is_scanned(self) -> None:
        chain_id = "45" + "0815"
        root = make_repo({"apps/api/src/modules/cache/a.ts": "const id = " + chain_id + ";\n"})
        self.assertEqual(len(verify.rule_r10(root)), 1)

    def test_build_output_at_known_roots_is_skipped(self) -> None:
        self.assertTrue(verify.skipped("contracts/out/A.json"))
        self.assertTrue(verify.skipped("contracts/cache/x"))
        self.assertTrue(verify.skipped("apps/api/dist/a.js"))
        self.assertTrue(verify.skipped("packages/shared/node_modules/x/a.ts"))
        self.assertFalse(verify.skipped("apps/api/src/build/a.ts"))
        self.assertFalse(verify.skipped("apps/api/src/out/a.ts"))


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

    def test_float_checks_fail(self) -> None:
        root = make_repo(
            {
                "a.ts": "const n = parseFloat(text);\n",
                "b.ts": "const w = x * 1e18;\n",
                "c.ts": "const w = x * 10 ** 18;\n",
                "d.ts": "const s = z.object({ dailyLimit: z.number() });\n",
                "e.ts": "const n = Number(req.body.amountAokrw);\n",
                "f.ts": "const n = Number(row.price);\n",
                "g.ts": "const w = Math.pow(10, 18);\n",
            }
        )
        self.assertEqual(sorted(v[1] for v in verify.rule_r4(root)), ["a.ts", "b.ts", "c.ts", "d.ts", "e.ts", "f.ts", "g.ts"])

    def test_float_checks_allow_safe_code(self) -> None:
        root = make_repo(
            {
                "a.ts": "const w = x * 10n ** 18n;\nconst r = Number(row.retryCount);\n"
                "const s = z.object({ capture: z.number(), reused: z.number(), expiresAtMs: z.number() });\n"
                "const e = 1e3;\n",
                "b.ts": "const n = parseFloat(t); // verify-allow: R4 화면 비율\n",
            }
        )
        self.assertEqual(verify.rule_r4(root), [])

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
            sorted(set(v[1] for v in found)),
            ["apps/api/.env.example", "apps/api/src/a.ts", "apps/api/src/c.ts", "apps/api/src/d.ts", "apps/app/src/b.ts"],
        )

    def test_example_env_chain_names_fail(self) -> None:
        root = make_repo(
            {
                "apps/api/.env.example": "CHAIN_" + "ID=\nMAROO_RPC_" + "URL=\n# ESCROW_ADDRESS=\nEMAIL_ADDRESS=\nDATABASE_URL=\n",
            }
        )
        self.assertEqual([v[2] for v in verify.rule_r10(root)], [1, 2, 3])

    def test_number_spellings_fail(self) -> None:
        a = "45" + "0_815"
        b = "0x" + "6e0ff"
        c = "41" + "001"
        d = "45" + "0815n"
        root = make_repo({"apps/api/src/" + n + ".ts": "const x = " + v + ";\n" for n, v in zip("abcd", (a, b, c, d))})
        self.assertEqual(len(verify.rule_r10(root)), 4)

    def test_only_scripts_verify_files_are_exempt(self) -> None:
        chain_id = "45" + "0815"
        root = make_repo(
            {
                "scripts/verify.py": "x = " + chain_id + "\n",
                "apps/api/src/verify.py": "x = " + chain_id + "\n",
            }
        )
        self.assertEqual([v[1] for v in verify.rule_r10(root)], ["apps/api/src/verify.py"])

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
    def test_policy_hash_in_deployment_json_passes_but_other_hex_fails(self) -> None:
        h = "0x" + "dd" * 32
        root = make_repo(
            {
                "packages/shared/src/config/deployments/450815.testnet.json": '{\n  "policyHash": "' + h + '"\n}\n',
                "packages/shared/src/config/deployments/1.testnet.json": '{\n  "key": "' + h + '"\n}\n',
            }
        )
        found = verify.rule_r5(root)
        self.assertEqual([v[1] for v in found], ["packages/shared/src/config/deployments/1.testnet.json"])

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

    def test_secrets_in_example_comments_fail(self) -> None:
        sk = "sk-" + "b" * 40
        tok = "TWILIO_AUTH_" + "TOKEN " + "0123456789abcdef" * 2
        key = "0x" + "ab" * 32
        root = make_repo(
            {
                "apps/api/a.env.example": "# 예: " + sk + "\nA=\n",
                "apps/api/b.env.example": "# " + tok + "\nB=\n",
                "apps/api/c.env.example": "# 키 " + key + "\nC=\n",
            }
        )
        self.assertEqual(
            sorted(v[1] for v in verify.rule_r5(root)),
            ["apps/api/a.env.example", "apps/api/b.env.example", "apps/api/c.env.example"],
        )

    def test_twilio_token_and_hex64_in_source_fail(self) -> None:
        tok = "const authToken = '" + "0123456789abcdef" * 2 + "';\n"
        key = "const k = '" + "ab" * 32 + "';\n"
        root = make_repo({"apps/api/src/a.ts": tok, "apps/api/src/b.ts": key, "apps/api/src/b.test.ts": key})
        self.assertEqual(sorted(v[1] for v in verify.rule_r5(root)), ["apps/api/src/a.ts", "apps/api/src/b.ts"])

    def test_expo_public_secret_names_fail(self) -> None:
        names = ["EXPO_PUBLIC_" + n for n in ("OPENAI_KEY", "STORE_SECRET", "SERVER_TOKEN")]
        root = make_repo({"apps/app/src/a.ts": "\n".join("const x = process.env." + n + ";" for n in names) + "\n"})
        self.assertEqual(len(verify.rule_r5(root)), 3)

    def test_repo_example_files_are_empty(self) -> None:
        """이 저장소의 실제 예시 파일에 값이 없다."""
        repo = Path(verify.__file__).resolve().parent.parent
        found = [v for v in verify.rule_r5(repo) if v[1].endswith(".example")]
        self.assertEqual(found, [])


class GateTest(unittest.TestCase):
    def test_missing_example_env_files_fail(self) -> None:
        root = make_repo({"apps/api/.env.example": "A=\n"})
        found = verify.rule_e1(root)
        self.assertEqual(len(found), 4)
        self.assertNotIn("apps/api/.env.example", [v[1] for v in found])

    def test_repo_has_all_example_files(self) -> None:
        repo = Path(verify.__file__).resolve().parent.parent
        self.assertEqual(verify.rule_e1(repo), [])

    def test_missing_root_scripts_fail(self) -> None:
        found = verify.missing_scripts({"lint": "x"})
        self.assertEqual([v[3] for v in found], ["루트 scripts에 typecheck이 없다", "루트 scripts에 test이 없다"])
        self.assertEqual(verify.missing_scripts({"lint": "a", "typecheck": "b", "test": "c"}), [])


class T1Test(unittest.TestCase):
    def setUp(self) -> None:
        self._saved = os.environ.pop("VERIFY_ALLOW_T1", None)

    def tearDown(self) -> None:
        os.environ.pop("VERIFY_ALLOW_T1", None)
        if self._saved is not None:
            os.environ["VERIFY_ALLOW_T1"] = self._saved

    def test_source_without_test_fails(self) -> None:
        root = make_repo({"packages/a/src/x.ts": "export const x = 1;\n"})
        stage(root, "packages/a/src/x.ts")
        found = verify.rule_t1(root)
        self.assertEqual([(v[0], v[1]) for v in found], [("T1", "packages/a")])

    def test_source_with_test_in_same_package_passes(self) -> None:
        root = make_repo({"packages/a/src/x.ts": "1\n", "packages/a/src/x.test.ts": "1\n"})
        stage(root, "packages/a/src/x.ts", "packages/a/src/x.test.ts")
        self.assertEqual(verify.rule_t1(root), [])

    def test_test_in_other_package_does_not_count(self) -> None:
        root = make_repo({"packages/a/src/x.ts": "1\n", "packages/b/src/y.test.ts": "1\n"})
        stage(root, "packages/a/src/x.ts", "packages/b/src/y.test.ts")
        self.assertEqual(len(verify.rule_t1(root)), 1)

    def test_nothing_staged_is_skipped(self) -> None:
        root = make_repo({"packages/a/src/x.ts": "1\n"})
        self.assertEqual(verify.rule_t1(root), [])

    def test_env_var_allows_with_reason(self) -> None:
        root = make_repo({"packages/a/src/x.ts": "1\n"})
        stage(root, "packages/a/src/x.ts")
        os.environ["VERIFY_ALLOW_T1"] = "타입만 바꿈"
        self.assertEqual(verify.rule_t1(root), [])


class R8Test(unittest.TestCase):
    def test_skipped_without_wiki(self) -> None:
        root = make_repo({"a.txt": "x\n"})
        self.assertEqual(verify.rule_r8(root), [])


class ContractGateTest(unittest.TestCase):
    def test_skipped_without_contracts_dir(self) -> None:
        root = make_repo({"package.json": '{"scripts": {"contracts:test": "exit 1"}}\n'})
        self.assertEqual(verify.run_contract_gates(root), [])

    def test_failing_forge_test_is_reported(self) -> None:
        root = make_repo(
            {
                "package.json": '{"scripts": {"contracts:test": "exit 1"}}\n',
                "contracts/foundry.toml": "[profile.default]\n",
            }
        )
        found = verify.run_contract_gates(root)
        self.assertEqual([v[0] for v in found], ["T0"])

    def test_passing_gates_and_abi_check(self) -> None:
        root = make_repo(
            {
                "package.json": '{"scripts": {"contracts:test": "exit 0", "contracts:abi:check": "exit 1"}}\n',
                "contracts/foundry.toml": "[profile.default]\n",
            }
        )
        found = verify.run_contract_gates(root)
        self.assertEqual([v[0] for v in found], ["A0"])
# ======================================================== UI1 시험 (레인 B: packages/ui 부품)
class UI1Test(unittest.TestCase):
    def test_color_and_text_in_part_fail(self) -> None:
        hangul = chr(0xAC00) + chr(0xB098)
        root = make_repo(
            {
                "packages/ui/src/base/A/A.styles.ts": "export const c = '#1E2320';\n",
                "packages/ui/src/base/B/B.styles.ts": "export const c = 'rgba(0,0,0,0.4)';\n",
                "packages/ui/src/base/C/C.tsx": "export const t = '" + hangul + "';\n",
            }
        )
        found = verify.rule_ui1(root)
        self.assertEqual(
            sorted(v[1] for v in found),
            ["packages/ui/src/base/A/A.styles.ts", "packages/ui/src/base/B/B.styles.ts", "packages/ui/src/base/C/C.tsx"],
        )

    def test_comments_tokens_stories_tests_and_art_are_exempt(self) -> None:
        hangul = chr(0xAC00) + chr(0xB098)
        root = make_repo(
            {
                "packages/ui/src/base/A/A.tsx": "// " + hangul + " #FFFFFF\n/** " + hangul + " */\n/*\n " + hangul + "\n*/\nexport const a = 1;\n",
                "packages/ui/src/tokens.ts": "export const ink = '#1E2320';\n",
                "packages/ui/src/base/A/A.stories.tsx": "export const s = '" + hangul + "';\n",
                "packages/ui/src/base/A/A.test.tsx": "export const s = '#FFF';\n",
                "packages/ui/src/yongi/Y/Y.art.ts": "export const s = '#FFFFFF';\n",
                "packages/ui/src/testing/index.ts": "export const s = '#FFF';\n",
                "apps/app/x.ts": "export const s = '#FFF';\n",
            }
        )
        self.assertEqual(verify.rule_ui1(root), [])

    def test_allow_marker_needs_reason(self) -> None:
        root = make_repo(
            {
                "packages/ui/src/base/A/A.tsx": "// verify-allow: UI1 그림 에셋\nexport const c = '#FFF';\n",
                "packages/ui/src/base/B/B.tsx": "// verify-allow: UI1\nexport const c = '#FFF';\n",
            }
        )
        self.assertEqual([v[1] for v in verify.rule_ui1(root)], ["packages/ui/src/base/B/B.tsx"])

    def test_repo_ui_parts_are_clean(self) -> None:
        repo = Path(verify.__file__).resolve().parent.parent
        self.assertEqual(verify.rule_ui1(repo), [])


class UI2Test(unittest.TestCase):
    def test_drift_fails_and_same_passes(self) -> None:
        import gen_tokens

        data = {"color": {"ink": "#111111"}, "species": {}, "font": {}, "fontSize": {}, "lineHeight": {},
                "radius": {}, "size": {}, "space": {}, "shadow": {}, "motion": {}}
        text = gen_tokens.render(data)
        root = make_repo({"design/tokens.json": json.dumps(data), "packages/ui/src/tokens.ts": text})
        self.assertEqual(verify.rule_ui2(root), [])
        (root / "packages/ui/src/tokens.ts").write_text(text + "// 손으로 고침\n", encoding="utf-8")
        self.assertEqual([v[0] for v in verify.rule_ui2(root)], ["UI2"])

    def test_repo_tokens_are_in_sync(self) -> None:
        repo = Path(verify.__file__).resolve().parent.parent
        self.assertEqual(verify.rule_ui2(repo), [])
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
                "apps/api/src/f.ts": "await bundler.sendUserOperation(op);\n",
                "apps/api/src/g.ts": "const a = signAuthorization(x);\n",
                "apps/api/src/h.ts": "const a = toAccount(x);\n",
                "apps/api/src/i.ts": "await rpc.request({ method: 'eth_sendRawTransaction', params: [raw] });\n",
                "apps/api/src/j.ts": "import { generateKey } from \"viem/accounts\";\n",
                "apps/api/src/k.ts": "const sig = await signer.signUserOperation(op);\n",
                "apps/api/src/l.ts": "const m = await import('viem/accounts');\n",
            }
        )
        self.assertEqual(sorted(v[1] for v in verify.rule_r2(root)), ["apps/api/src/" + n + ".ts" for n in "abcdefghijkl"])

    def test_reads_tests_and_other_folders_pass(self) -> None:
        root = make_repo(
            {
                "apps/api/src/read.ts": "const b = await client.getBalance({ address });\n",
                "apps/api/src/x.spec.ts": "privateKeyToAccount(k);\n",
                "packages/other/y.ts": "privateKeyToAccount(k);\n",
            }
        )
        self.assertEqual(verify.rule_r2(root), [])

    def test_viem_accounts_import_with_allow_marker_passes(self) -> None:
        # 목 가게 환불 서명이 쓰는 모양: import 줄 바로 위에 사유와 함께 허용
        ok = make_repo({"apps/api/src/modules/mocks/refund-sender.ts": "// verify-allow: R2 목 가게 환불 서명 (호재 확인)\nimport { privateKeyToAccount } from \"viem/accounts\";\n"})
        self.assertEqual(verify.rule_r2(ok), [])

    def test_allow_marker_with_reason_passes(self) -> None:
        ok = make_repo({"apps/api/src/modules/market/escrow-operator.ts": "// verify-allow: R2 중고 에스크로 운영자 키 (Y-17)\nconst k = privateKeyToAccount(op);\n"})
        self.assertEqual(verify.rule_r2(ok), [])
        no_reason = make_repo({"apps/api/src/modules/market/escrow-operator.ts": "// verify-allow: R2\nconst k = privateKeyToAccount(op);\n"})
        self.assertEqual(len(verify.rule_r2(no_reason)), 1)

    def test_allow_marker_is_not_honored_outside_the_allowed_files(self) -> None:
        marker = "// verify-allow: R2 사유가 있어도 허용 파일이 아니면 안 된다\nconst k = privateKeyToAccount(op);\n"
        for path in ["apps/api/src/m.ts", "apps/api/src/modules/market/market.service.ts", "apps/api/src/modules/agent/x.ts", "apps/api/src/modules/market/other-sender.ts"]:
            self.assertEqual(len(verify.rule_r2(make_repo({path: marker}))), 1, path)
        for path in [
            "apps/api/src/modules/market/escrow-operator.ts",
            "apps/api/src/modules/mocks/refund-sender.ts",
            "apps/api/src/config/env.ts",
            "apps/api/src/config/config.ts",
        ]:
            self.assertEqual(verify.rule_r2(make_repo({path: marker})), [], path)


class R2ScopeTest(unittest.TestCase):
    def test_scans_every_app_and_package_src_not_only_api(self) -> None:
        root = make_repo(
            {
                "apps/app/src/a.ts": "const k = privateKeyToAccount(x);\n",
                "apps/call-bridge/src/b.ts": "await c.sendTransaction({ to });\n",
                "packages/shared/src/c.ts": "const w = createWalletClient({});\n",
                "packages/ui/src/d.tsx": "import { x } from \"viem/accounts\";\n",
            }
        )
        self.assertEqual(sorted(v[1] for v in verify.rule_r2(root)), ["apps/app/src/a.ts", "apps/call-bridge/src/b.ts", "packages/shared/src/c.ts", "packages/ui/src/d.tsx"])

    def test_tests_and_non_src_folders_and_the_human_run_ops_package_pass(self) -> None:
        root = make_repo(
            {
                "apps/app/src/a.spec.ts": "privateKeyToAccount(k);\n",
                "packages/shared/src/c.test.ts": "privateKeyToAccount(k);\n",
                "packages/ui/scripts/d.ts": "privateKeyToAccount(k);\n",
                "packages/chain-ops/src/guards.ts": "const a = privateKeyToAccount(k);\n",
            }
        )
        self.assertEqual(verify.rule_r2(root), [])

    def test_double_slash_inside_a_string_does_not_hide_the_rest_of_the_line(self) -> None:
        root = make_repo(
            {
                "apps/api/src/a.ts": "const u = \"http://x\"; const a = privateKeyToAccount(k);\n",
                "apps/api/src/b.ts": "const u = `https://x/${y}`; await c.sendTransaction({ to });\n",
                "apps/api/src/c.ts": "const ok = privateKeyToAccount(k); // 뒤의 주석\n",
            }
        )
        self.assertEqual(sorted(v[1] for v in verify.rule_r2(root)), ["apps/api/src/a.ts", "apps/api/src/b.ts", "apps/api/src/c.ts"])
        comment_only = make_repo({"apps/api/src/d.ts": "const n = 1; // privateKeyToAccount is not allowed here\nconst s = 'a//b'; // sendTransaction\n"})
        self.assertEqual(verify.rule_r2(comment_only), [])

    def test_noble_curves_secp256k1_signing_is_flagged(self) -> None:
        root = make_repo(
            {
                "apps/api/src/a.ts": "import { secp256k1 } from \"@noble/curves/secp256k1\";\n",
                "apps/api/src/b.ts": "const sig = secp256k1.sign(hash, key);\n",
                "apps/api/src/c.ts": "import * as s from '@noble/secp256k1';\n",
                "apps/api/src/d.ts": "const sig = await secp256k1.signAsync(h, k);\n",
            }
        )
        self.assertEqual(sorted(v[1] for v in verify.rule_r2(root)), ["apps/api/src/" + n + ".ts" for n in "abcd"])
        reads = make_repo({"apps/api/src/e.ts": "const ok = secp256k1.verify(sig, hash, pub);\n"})
        self.assertEqual(verify.rule_r2(reads), [])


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

    def test_agents_perms_pouchi_are_scanned_and_retry_limit_zero_is_allowed(self) -> None:
        root = make_repo(
            {
                "apps/api/src/modules/agents/a.ts": "jobs.register('x', h, { retryLimit: 3 });\n",
                "apps/api/src/modules/perms/b.ts": "const retries = 2;\n",
                "apps/api/src/modules/pouchi/c.ts": "await withBackoff(f);\n",
                "apps/api/src/modules/agents/ok.ts": "jobs.register('x', h, { retryLimit: 0 });\n",
            }
        )
        self.assertEqual(sorted(v[1] for v in verify.rule_r9(root)), [
            "apps/api/src/modules/agents/a.ts",
            "apps/api/src/modules/perms/b.ts",
            "apps/api/src/modules/pouchi/c.ts",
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


# ======================================================== D0 시험 (레인 앱)
class D0Test(unittest.TestCase):
    BOARD = "design/_incoming/2026-11-30b/Start.dc.html"

    def test_route_with_comment_and_board_passes(self) -> None:
        root = make_repo(
            {
                self.BOARD: "<html></html>\n",
                "apps/app/app/(auth)/start.tsx": "// design: Start.dc.html 2026-11-30b\nexport default function S() { return null; }\n",
            }
        )
        self.assertEqual(verify.rule_d0(root), [])

    def test_path_form_comment_passes(self) -> None:
        root = make_repo(
            {
                self.BOARD: "<html></html>\n",
                "apps/app/app/start.tsx": "// design: design/_incoming/2026-11-30b/Start.dc.html\nexport default 1;\n",
            }
        )
        self.assertEqual(verify.rule_d0(root), [])

    def test_missing_comment_fails_and_layout_is_exempt(self) -> None:
        root = make_repo(
            {
                "apps/app/app/_layout.tsx": "export default function L() { return null; }\n",
                "apps/app/app/(tabs)/_layout.tsx": "export default function L() { return null; }\n",
                "apps/app/app/(auth)/login.tsx": "export default function S() { return null; }\n",
            }
        )
        self.assertEqual([v[1] for v in verify.rule_d0(root)], ["apps/app/app/(auth)/login.tsx"])

    def test_missing_board_file_fails(self) -> None:
        root = make_repo(
            {"apps/app/app/(auth)/start.tsx": "// design: Start.dc.html 2026-11-30b\nexport default 1;\n"}
        )
        found = verify.rule_d0(root)
        self.assertEqual(len(found), 1)
        self.assertIn("시안 보드 파일이 없다", found[0][3])

    def test_comment_must_be_in_the_head_and_name_a_board(self) -> None:
        root = make_repo(
            {
                self.BOARD: "<html></html>\n",
                "apps/app/app/a.tsx": "\n\n\n\n\n\n\n\n\n// design: Start.dc.html 2026-11-30b\n",
                "apps/app/app/b.tsx": "// design: Start.tsx 2026-11-30b\n",
            }
        )
        self.assertEqual(sorted(v[1] for v in verify.rule_d0(root)), ["apps/app/app/a.tsx", "apps/app/app/b.tsx"])

    def test_every_design_line_is_checked_when_a_route_owns_several_boards(self) -> None:
        root = make_repo(
            {
                self.BOARD: "<html></html>\n",
                "apps/app/app/ok.tsx": "// design: Start.dc.html 2026-11-30b\n// design: Start.dc.html 2026-11-30b\n",
                "apps/app/app/bad.tsx": "// design: Start.dc.html 2026-11-30b\n// design: Nope.dc.html 2026-11-30b\n",
            }
        )
        self.assertEqual([v[1] for v in verify.rule_d0(root)], ["apps/app/app/bad.tsx"])

    def test_other_folders_are_not_checked(self) -> None:
        root = make_repo({"apps/app/features/x.tsx": "export default 1;\n", "apps/api/src/a.ts": "export default 1;\n"})
        self.assertEqual(verify.rule_d0(root), [])

    def test_repo_routes_pass(self) -> None:
        repo = Path(verify.__file__).resolve().parent.parent
        self.assertEqual(verify.rule_d0(repo), [])


class C12Test(unittest.TestCase):
    P = "apps/call-bridge/src/m.ts"

    def check(self, code: str) -> List[int]:
        root = make_repo({self.P: code})
        return [v[2] for v in verify.rule_c12(root)]

    def test_dial_after_check_of_same_number_passes(self) -> None:
        self.assertEqual(self.check("function f(to: string) {\n  assertNumberAllowed(to, list);\n  return port.dial({ to, plan }, emit);\n}\n"), [])

    def test_check_inside_try_block_counts_for_the_function(self) -> None:
        code = "async start(to: string) {\n  try {\n    assertNumberAllowed(to, a);\n  } catch (e) {\n    return 1;\n  }\n  await t.dial({ to }, emit);\n}\n"
        self.assertEqual(self.check(code), [])

    def test_dial_without_check_fails(self) -> None:
        self.assertEqual(self.check("function f(to: string) {\n  return port.dial({ to }, emit);\n}\n"), [2])

    def test_check_after_dial_fails(self) -> None:
        self.assertEqual(self.check("function f(to: string) {\n  port.dial({ to }, emit);\n  assertNumberAllowed(to, list);\n}\n"), [2])

    def test_check_in_another_function_does_not_count(self) -> None:
        code = "function a(to: string) {\n  assertNumberAllowed(to, l);\n}\nfunction b(to: string) {\n  port.dial({ to }, emit);\n}\n"
        self.assertEqual(self.check(code), [5])

    def test_check_of_a_different_number_does_not_count(self) -> None:
        code = "function f(to: string, other: string) {\n  assertNumberAllowed(other, l);\n  port.dial({ to }, emit);\n}\n"
        self.assertEqual(self.check(code), [3])

    def test_arrow_function_is_its_own_scope(self) -> None:
        code = "function f(to: string) {\n  assertNumberAllowed(to, l);\n  run(() => {\n    port.dial({ to }, emit);\n  });\n}\n"
        self.assertEqual(self.check(code), [4])

    def test_handoff_leg_needs_its_own_check(self) -> None:
        self.assertEqual(self.check("class S {\n  go() {\n    this.leg.handoff(this.plan.handoffTo);\n  }\n}\n"), [3])
        ok = "class S {\n  go() {\n    assertNumberAllowed(this.plan.handoffTo, l);\n    this.leg.handoff(this.plan.handoffTo);\n  }\n}\n"
        self.assertEqual(self.check(ok), [])

    def test_conference_and_participants_create_are_flagged(self) -> None:
        self.assertEqual(self.check("function f(to: string) {\n  client.conferences(sid).participants.create({ to });\n}\n"), [2])
        self.assertEqual(self.check("function f(to: string) {\n  conference(to);\n}\n"), [2])

    def test_aliased_calls_create_is_flagged(self) -> None:
        self.assertEqual(self.check("function f(to: string) {\n  const c = client.calls;\n  c.create({ to });\n}\n"), [2])
        self.assertEqual(self.check("function f(to: string) {\n  const { create } = client.calls;\n}\n"), [2])
        self.assertEqual(self.check("function f(to: string) {\n  client.calls.create({ to });\n}\n"), [2])

    def test_comments_and_strings_are_ignored(self) -> None:
        code = "/** port.dial(to) 설명 */\n/*\n port.dial(x)\n*/\n// port.dial(y)\nconst s = 'port.dial(z)';\nconst t = `calls.create(${1})`;\n"
        self.assertEqual(self.check(code), [])

    def test_assert_in_a_block_comment_does_not_count(self) -> None:
        code = "function f(to: string) {\n  /* assertNumberAllowed(to, l); */\n  port.dial({ to }, emit);\n}\n"
        self.assertEqual(self.check(code), [3])

    def test_method_declaration_is_not_a_call(self) -> None:
        self.assertEqual(self.check("interface P { dial(req: R): Promise<L>; }\nclass M { dial(req: R) { return 1; } }\n"), [])

    def test_tests_and_other_folders_are_not_checked(self) -> None:
        root = make_repo({"apps/call-bridge/test/a.test.ts": "port.dial(x);\n", "apps/call-bridge/src/a.test.ts": "port.dial(x);\n", "apps/api/src/a.ts": "port.dial(x);\n"})
        self.assertEqual(verify.rule_c12(root), [])

    def test_allow_marker_needs_reason(self) -> None:
        self.assertEqual(self.check("// verify-allow: C12 시험 도구\nport.dial(x);\nport.dial(y);\n"), [3])

    def test_repo_bridge_passes(self) -> None:
        repo = Path(verify.__file__).resolve().parent.parent
        self.assertEqual(verify.rule_c12(repo), [])


# ---------------------------------------------------------------- 대화 사진 규칙 (P1, Y-35)
class P1Test(unittest.TestCase):
    def test_image_use_outside_allowed_files_fails(self) -> None:
        root = make_repo(
            {
                "apps/api/src/modules/calls/a.ts": "const m = { role: 'user', images: imgs };\n",
                "apps/api/src/modules/peer/b.ts": "import type { LlmImage } from '../agent/llm/llm-provider';\n",
                "apps/api/src/modules/agent/prompts/peer.ko.ts": "const x = await photos.imagesFor(u, ids);\n",
                "apps/api/src/modules/agent/c.ts": "const url = m.images;\n",
            }
        )
        self.assertEqual(sorted(v[1] for v in verify.rule_p1(root)), ["apps/api/src/modules/agent/c.ts", "apps/api/src/modules/agent/prompts/peer.ko.ts", "apps/api/src/modules/calls/a.ts", "apps/api/src/modules/peer/b.ts"])

    def test_allowed_files_tests_and_comments_pass(self) -> None:
        root = make_repo(
            {
                "apps/api/src/modules/agent/agent.service.ts": "const m = { images: trigger.images };\n",
                "apps/api/src/modules/chat/chat.service.ts": "const images = await this.photos.imagesFor(u, ids);\n",
                "apps/api/src/modules/calls/a.spec.ts": "const m = { images: [] };\n",
                "apps/api/src/modules/calls/b.ts": "// 사진 images: 는 여기서 다루지 않는다\n",
            }
        )
        self.assertEqual(verify.rule_p1(root), [])

    def test_note_edit_input_with_photos_fails(self) -> None:
        root = make_repo(
            {
                "apps/api/src/modules/notes/note-edit.job.ts": "const input = history.map((m) => m.content + photoNote);\n",
                "apps/api/src/modules/memory/memory-editor.ts": "const rows = await repo.chatPhotos(userId);\n",
                "apps/api/src/modules/agent/note-update-job.ts": "const x = 1; // 사진\nconst y = '사진';\n",
            }
        )
        found = verify.rule_p1(root)
        self.assertEqual(sorted((v[1], v[2]) for v in found), [("apps/api/src/modules/agent/note-update-job.ts", 2), ("apps/api/src/modules/memory/memory-editor.ts", 1), ("apps/api/src/modules/notes/note-edit.job.ts", 1)])

    def test_note_edit_input_without_photos_passes(self) -> None:
        root = make_repo({"apps/api/src/modules/notes/note-edit.job.ts": "const input = history.filter((m) => m.role === 'user').map((m) => m.content);\n"})
        self.assertEqual(verify.rule_p1(root), [])

    def test_allow_marker_needs_reason(self) -> None:
        root = make_repo({"apps/api/src/modules/calls/a.ts": "// verify-allow: P1 사유\nconst m = { images: x };\nconst n = { images: y };\n"})
        self.assertEqual([v[2] for v in verify.rule_p1(root)], [3])

    def test_repo_passes(self) -> None:
        repo = Path(verify.__file__).resolve().parent.parent
        self.assertEqual(verify.rule_p1(repo), [])


if __name__ == "__main__":
    unittest.main()
