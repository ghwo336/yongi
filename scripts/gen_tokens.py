#!/usr/bin/env python3
"""design/tokens.json -> packages/ui/src/tokens.ts 생성 (docs/wiki/design/tokens.md).

사용: python3 -I scripts/gen_tokens.py [--check]
  (인자 없음) 생성 파일을 쓴다. 이미 같으면 아무것도 바꾸지 않는다.
  --check     파일을 쓰지 않고, 생성 결과가 지금 파일과 다르면 1로 끝난다.
루트 명령: pnpm ui:tokens. 생성 파일은 손으로 고치지 않는다 (원본은 design/tokens.json).
"""
import json
import re
import sys
from pathlib import Path
from typing import Any, List

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "design" / "tokens.json"
TARGET = ROOT / "packages" / "ui" / "src" / "tokens.ts"

HEADER = (
    "// 생성 파일. 손으로 고치지 않는다.\n"
    "// 원본: design/tokens.json (디자인 세션이 고친다). 다시 만들기: pnpm ui:tokens\n"
)

SHADOW = re.compile(r"^(-?\d+(?:\.\d+)?) (-?\d+(?:\.\d+)?) (\d+(?:\.\d+)?) (rgba?\([^)]*\))$")


def ts_literal(value: Any, indent: int = 0) -> str:
    pad = "  " * indent
    inner = "  " * (indent + 1)
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return json.dumps(value)
    if isinstance(value, str):
        return json.dumps(value, ensure_ascii=False)
    if isinstance(value, list):
        return "[" + ", ".join(ts_literal(v, indent) for v in value) + "]"
    if isinstance(value, dict):
        if not value:
            return "{}"
        lines = []
        for key, item in value.items():
            name = key if re.match(r"^[A-Za-z_][A-Za-z0-9_]*$", key) else json.dumps(key)
            lines.append(inner + name + ": " + ts_literal(item, indent + 1) + ",")
        return "{\n" + "\n".join(lines) + "\n" + pad + "}"
    raise TypeError("지원하지 않는 값: " + repr(value))


def parse_shadow(text: str) -> dict:
    match = SHADOW.match(text)
    if not match:
        raise ValueError("그림자 값을 읽을 수 없다: " + text)
    return {
        "offsetX": float(match.group(1)),
        "offsetY": float(match.group(2)),
        "blur": float(match.group(3)),
        "color": match.group(4),
    }


def render(data: dict) -> str:
    out: List[str] = [HEADER]
    sections = [
        ("color", data["color"]),
        ("species", data["species"]),
        ("font", data["font"]),
        ("fontSize", data["fontSize"]),
        ("lineHeight", data["lineHeight"]),
        ("radius", data["radius"]),
        ("size", data["size"]),
        ("space", data["space"]),
        ("shadow", {k: parse_shadow(v) for k, v in data["shadow"].items()}),
        ("motion", data["motion"]),
    ]
    for optional in ("opacity", "elevation"):
        if optional in data:
            sections.append((optional, data[optional]))
    for name, value in sections:
        out.append("export const " + name + " = " + ts_literal(value) + " as const;\n")
    out.append(
        "export type SpeciesKey = keyof typeof species;\n"
        "export type ColorKey = keyof typeof color;\n"
        "/** 종 강조색 이름 (종별 테마가 정한다) */\n"
        "export type AccentKey = keyof (typeof species)[SpeciesKey];\n"
        "export type ColorToken = ColorKey | AccentKey;\n"
    )
    return "\n".join(out)


def main(argv: List[str]) -> int:
    check = "--check" in argv
    data = json.loads(SOURCE.read_text(encoding="utf-8"))
    text = render(data)
    current = TARGET.read_text(encoding="utf-8") if TARGET.is_file() else None
    if check:
        if current != text:
            print("tokens.ts가 tokens.json과 다르다. pnpm ui:tokens 를 돌린다.")
            return 1
        return 0
    if current != text:
        TARGET.parent.mkdir(parents=True, exist_ok=True)
        TARGET.write_text(text, encoding="utf-8")
        print("wrote " + str(TARGET.relative_to(ROOT)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
