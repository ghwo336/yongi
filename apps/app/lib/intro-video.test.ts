import { clockText, introVideoUrl } from "./intro-video";

describe("용이 소개 영상 주소와 시간 글 (DR-113)", () => {
  it("서버 주소에서 /api/media/intro.mp4를 만든다 (끝 빗금은 뗀다)", () => {
    expect(introVideoUrl("https://api.example")).toBe("https://api.example/api/media/intro.mp4");
    expect(introVideoUrl("https://api.example//")).toBe("https://api.example/api/media/intro.mp4");
  });

  it("서버 주소가 비면 빈 주소", () => {
    expect(introVideoUrl("")).toBe("");
    expect(introVideoUrl("  ")).toBe("");
  });

  it("시간 글은 분:초 두 자리", () => {
    expect(clockText(0)).toBe("0:00");
    expect(clockText(12.7)).toBe("0:12");
    expect(clockText(52)).toBe("0:52");
    expect(clockText(75)).toBe("1:15");
    expect(clockText(-3)).toBe("0:00");
  });
});
