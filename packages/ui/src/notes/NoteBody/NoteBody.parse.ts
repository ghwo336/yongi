/** 노트 본문 md의 좁은 읽기: 목록(`- `), 굵게(`**`), 문단(빈 줄), 링크(`[[경로]]`) 넷만. 파서를 들이지 않는다. */

export type Inline = { kind: "text"; text: string } | { kind: "bold"; text: string } | { kind: "link"; path: string };
export type Block = { kind: "list"; items: Inline[][] } | { kind: "paragraph"; lines: Inline[][] };

/** 나머지 md 기호(제목 #, 인용 >, 코드 `, 그림과 [글](주소))는 기호만 지우고 글만 남긴다. */
function plain(line: string): string {
  return line
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/`+/g, "");
}

export function parseInline(raw: string): Inline[] {
  const out: Inline[] = [];
  const re = /\[\[([^\]]+)\]\]|\*\*([^*]+)\*\*/g;
  let at = 0;
  for (let m = re.exec(raw); m; m = re.exec(raw)) {
    if (m.index > at) out.push({ kind: "text", text: plain(raw.slice(at, m.index)) });
    if (m[1] !== undefined) out.push({ kind: "link", path: m[1] });
    else out.push({ kind: "bold", text: plain(m[2] ?? "") });
    at = m.index + m[0].length;
  }
  if (at < raw.length) out.push({ kind: "text", text: plain(raw.slice(at)) });
  return out;
}

export function parseBlocks(md: string): Block[] {
  const blocks: Block[] = [];
  let paragraph: Inline[][] = [];
  let list: Inline[][] = [];
  const flush = () => {
    if (paragraph.length > 0) blocks.push({ kind: "paragraph", lines: paragraph });
    if (list.length > 0) blocks.push({ kind: "list", items: list });
    paragraph = [];
    list = [];
  };
  for (const line of md.replace(/\r\n?/g, "\n").split("\n")) {
    const trimmed = line.trim();
    if (trimmed === "" || trimmed.startsWith("```")) {
      flush();
      continue;
    }
    const item = /^[-*]\s+(.*)$/.exec(trimmed);
    if (item) {
      if (paragraph.length > 0) flush();
      list.push(parseInline(item[1] ?? ""));
      continue;
    }
    if (list.length > 0) flush();
    paragraph.push(parseInline(trimmed.replace(/^#{1,6}\s+/, "").replace(/^>\s?/, "")));
  }
  flush();
  return blocks;
}
