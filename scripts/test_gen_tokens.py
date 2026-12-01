"""scripts/gen_tokens.py 시험. 다시 돌려도 차이 없음, 생성 파일이 원본과 같음.
실행: pnpm test (python3 -I -m unittest discover -s scripts -p 'test_*.py')"""
from __future__ import annotations

import unittest

import gen_tokens


class GenTokensTest(unittest.TestCase):
    def test_render_is_deterministic(self) -> None:
        import json

        data = json.loads(gen_tokens.SOURCE.read_text(encoding="utf-8"))
        self.assertEqual(gen_tokens.render(data), gen_tokens.render(data))

    def test_committed_file_matches_source(self) -> None:
        """tokens.json을 고치고 pnpm ui:tokens를 안 돌렸으면 여기서 실패한다."""
        self.assertEqual(gen_tokens.main(["--check"]), 0)

    def test_shadow_is_parsed(self) -> None:
        self.assertEqual(
            gen_tokens.parse_shadow("0 4 16 rgba(30,35,32,0.08)"),
            {"offsetX": 0.0, "offsetY": 4.0, "blur": 16.0, "color": "rgba(30,35,32,0.08)"},
        )

    def test_bad_shadow_fails(self) -> None:
        with self.assertRaises(ValueError):
            gen_tokens.parse_shadow("none")

    def test_literal_rendering(self) -> None:
        self.assertEqual(gen_tokens.ts_literal([1, 2]), "[1, 2]")
        self.assertEqual(gen_tokens.ts_literal({"a": True}), "{\n  a: true,\n}")


if __name__ == "__main__":
    unittest.main()
