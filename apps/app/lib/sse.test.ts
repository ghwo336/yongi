import { SseHttpError, createSseParser, sseErrorDetail } from "./sse";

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

describe("SSE 오류 응답 (DR-94)", () => {
  it("JSON 오류 본문에서 코드와 이유 코드만 읽는다", () => {
    expect(sseErrorDetail({ error: { code: "VALIDATION", message: "말이 너무 길다", field: "text", reason: "too_long" } })).toEqual({ code: "VALIDATION", reason: "too_long" });
    expect(sseErrorDetail({ error: { code: "VALIDATION", message: "x" } })).toEqual({ code: "VALIDATION" });
  });

  it("본문이 오류 모양이 아니면 비어 있다 (문자열이 아닌 값도 거른다)", () => {
    expect(sseErrorDetail(null)).toEqual({});
    expect(sseErrorDetail("x")).toEqual({});
    expect(sseErrorDetail({ error: "x" })).toEqual({});
    expect(sseErrorDetail({ error: { code: 4, reason: {} } })).toEqual({});
  });

  it("SseHttpError는 상태 번호와 (있으면) 코드, 이유를 가진다", () => {
    const error = new SseHttpError(400, { code: "VALIDATION", reason: "too_long" });
    expect([error.status, error.code, error.reason]).toEqual([400, "VALIDATION", "too_long"]);
    expect(new SseHttpError(401).reason).toBeUndefined();
  });
});
