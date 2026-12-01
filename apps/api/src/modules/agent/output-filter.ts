/**
 * 말 거르기의 한 조각 (agent-runtime.md "루프" 4번): 모델 글에서 긴 줄표(U+2014)와 짧은 줄표(U+2013)를 없앤다 (CLAUDE.md 1).
 * 줄표와 그 둘레 공백은 쉼표와 공백 하나(", ")로 바뀐다 (conventions/writing.md: 쉼표로 끊는다).
 * 글 조각 사이에 줄표가 걸쳐 와도 되도록 조각 끝의 공백은 다음 글자를 볼 때까지 붙든다 (`flush()`가 남은 것을 내보낸다).
 */
const DASHES = new Set([String.fromCharCode(0x2014), String.fromCharCode(0x2013)]);

export class DashFilter {
  private held = "";
  private skipSpace = false;

  push(text: string): string {
    let out = "";
    for (const c of text) {
      if (DASHES.has(c)) {
        this.held = "";
        out += ", ";
        this.skipSpace = true;
      } else if (/\s/.test(c)) {
        if (!this.skipSpace) this.held += c;
      } else {
        this.skipSpace = false;
        out += this.held + c;
        this.held = "";
      }
    }
    return out;
  }

  flush(): string {
    const rest = this.held;
    this.held = "";
    return rest;
  }
}
