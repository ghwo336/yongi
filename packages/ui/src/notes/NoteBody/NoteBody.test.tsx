import { fontFamilyFor } from "../../Text";
import { render, screen, userEvent } from "@testing-library/react-native";
import { color } from "../../tokens";
import { NoteBody } from "./NoteBody";
import { parseBlocks, parseInline } from "./NoteBody.parse";

describe("NoteBody 읽기", () => {
  test("목록, 문단, 빈 줄 나눔", () => {
    const blocks = parseBlocks("- 가\n- 나\n\n문단 하나\n둘째 줄\n\n- 다");
    expect(blocks.map((b) => b.kind)).toEqual(["list", "paragraph", "list"]);
    expect(blocks[0]).toMatchObject({ items: [[{ text: "가" }], [{ text: "나" }]] });
    expect(blocks[1]).toMatchObject({ lines: [[{ text: "문단 하나" }], [{ text: "둘째 줄" }]] });
  });

  test("굵게와 [[링크]]", () => {
    expect(parseInline("가 **나** [[다/라]] 마")).toEqual([
      { kind: "text", text: "가 " },
      { kind: "bold", text: "나" },
      { kind: "text", text: " " },
      { kind: "link", path: "다/라" },
      { kind: "text", text: " 마" },
    ]);
  });

  test("그 밖의 md는 기호 없이 글로만", () => {
    expect(parseBlocks("# 제목\n> 인용\n`코드` [글](http://x) ![그림](http://y)")).toEqual([
      {
        kind: "paragraph",
        lines: [[{ kind: "text", text: "제목" }], [{ kind: "text", text: "인용" }], [{ kind: "text", text: "코드 글 그림" }]],
      },
    ]);
  });
});

describe("NoteBody", () => {
  test("목록은 list, 점 5, 항목 사이 6, 점과 글 사이 10, 글 15/23", async () => {
    await render(<NoteBody md={"- **생신** 3월 2일\n- 꽃"} />);
    expect(screen.getByTestId("note-body-list").props.accessibilityRole).toBe("list");
    expect(screen.getByTestId("note-body-list")).toHaveStyle({ gap: 6 });
    expect(screen.getAllByTestId("note-body-item")[0]).toHaveStyle({ gap: 10 });
    expect(screen.getAllByTestId("note-body-bullet")[0]).toHaveStyle({ width: 5, height: 5, marginTop: 9, backgroundColor: color.ink });
    expect(screen.getByText("생신")).toHaveStyle({ fontFamily: fontFamilyFor("600") });
    expect(screen.getByTestId("note-body")).toHaveStyle({ gap: 10 });
  });

  test("목록과 문단이 한 본문에 같이", async () => {
    await render(<NoteBody md={"- 가\n\n문단이에요"} />);
    expect(screen.getByTestId("note-body-list")).toBeTruthy();
    expect(screen.getByText("문단이에요")).toHaveStyle({ fontSize: 15, lineHeight: 23 });
  });

  test("링크: label로 그리고 ink 600 밑줄, 누르면 경로를 알린다", async () => {
    const onLink = jest.fn();
    await render(
      <NoteBody md="- 사는 곳 [[장소/엄마 집]]" links={[{ path: "장소/엄마 집", label: "장소 › 엄마 집", exists: true }]} onLink={onLink} />,
    );
    const link = screen.getByRole("link", { name: "장소 › 엄마 집" });
    expect(link).toHaveStyle({ fontFamily: fontFamilyFor("600"), textDecorationLine: "underline" });
    await userEvent.press(link);
    expect(onLink).toHaveBeenCalledWith("장소/엄마 집");
  });

  test("없어진 문서 링크는 회색 글이고 누를 수 없다", async () => {
    await render(<NoteBody md="[[장소/옛 회사]]" links={[{ path: "장소/옛 회사", label: "장소 › 옛 회사", exists: false }]} onLink={() => undefined} />);
    expect(screen.getByText("장소 › 옛 회사")).toHaveStyle({ color: color.chevron, fontFamily: fontFamilyFor("600"), textDecorationLine: "none" });
    expect(screen.queryByRole("link")).toBeNull();
  });

  test("links에 없는 경로는 경로 글 그대로", async () => {
    await render(<NoteBody md="가 [[장소/어딘가]]" />);
    expect(screen.getByText("가 장소/어딘가")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
  });

  test("굵게가 없는 글, 빈 글", async () => {
    await render(<NoteBody md="- 그냥 글" />);
    expect(screen.getByText("그냥 글")).toBeTruthy();
    await render(<NoteBody md="" />);
  });
});
