import { createSseParser } from "./sse";

describe("SSE 파서", () => {
  it("id와 data가 있는 프레임을 낸다", () => {
    const parser = createSseParser();
    expect(parser.push('id: e1\ndata: {"a":1}\n\n')).toEqual([{ id: "e1", data: '{"a":1}' }]);
  });

  it("조각 경계가 어디든 같은 결과", () => {
    const text = ': connected\n\nid: e1\ndata: one\n\nid: e2\ndata: two\n\n';
    for (let cut = 0; cut <= text.length; cut += 1) {
      const parser = createSseParser();
      const frames = [...parser.push(text.slice(0, cut)), ...parser.push(text.slice(cut))];
      expect(frames).toEqual([{ id: "e1", data: "one" }, { id: "e2", data: "two" }]);
    }
  });

  it("주석 줄(연결, 살려 두기)은 프레임이 아니다", () => {
    expect(createSseParser().push(": ping\n\n: ping\n\n")).toEqual([]);
  });

  it("CRLF와 CR 줄 끝, 여러 data 줄", () => {
    expect(createSseParser().push("id: a\r\ndata: x\r\ndata: y\r\n\r\n")).toEqual([{ id: "a", data: "x\ny" }]);
    expect(createSseParser().push("data: z\r\rdata: w\n\n")).toEqual([{ data: "z" }, { data: "w" }]);
  });

  it("id는 다음 프레임에 이어진다 (SSE 규칙), event는 이어지지 않는다", () => {
    const frames = createSseParser().push("id: a\nevent: e\ndata: 1\n\ndata: 2\n\n");
    expect(frames).toEqual([{ id: "a", event: "e", data: "1" }, { id: "a", data: "2" }]);
  });
});
