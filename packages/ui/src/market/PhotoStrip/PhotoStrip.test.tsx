import { AccessibilityInfo } from "react-native";
import { render, screen, userEvent } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { color } from "../../tokens";
import { PhotoStrip } from "./PhotoStrip";

const photos = [{ url: "https://example.invalid/a.jpg" }, { url: "https://example.invalid/b.jpg" }];

const photoLabel = (n: number, state: string) => (state === "ready" ? `사진 ${n}` : `사진 ${n}, ${state}`);

describe("PhotoStrip", () => {
  test("줄은 남는 높이를 먹지 않는다 (가로 ScrollView 기본 flexGrow 1이 카드 높이를 불렸다)", async () => {
    await render(<PhotoStrip photos={photos} photoLabel={photoLabel} addLabel="사진 넣기" />);
    expect(screen.getByTestId("photo-strip")).toHaveStyle({ flexGrow: 0 });
  });

  test("눌리지 않는 칸은 image, 눌리면 button, 이름은 photoLabel", async () => {
    await render(<PhotoStrip photos={photos} photoLabel={photoLabel} addLabel="사진 넣기" />);
    expect(screen.getAllByTestId("photo-cell")).toHaveLength(2);
    expect(screen.getByRole("image", { name: "사진 2" })).toBeTruthy();
    await render(<PhotoStrip photos={photos} onOpen={() => undefined} photoLabel={photoLabel} addLabel="사진 넣기" />);
    expect(screen.getByRole("button", { name: "사진 2" })).toBeTruthy();
  });

  test("사진을 누르면 index로 onOpen", async () => {
    const onOpen = jest.fn();
    await render(<PhotoStrip photos={photos} onOpen={onOpen} addLabel="사진 넣기" photoLabel={photoLabel} />);
    await userEvent.press(screen.getAllByTestId("photo-cell")[1]!);
    expect(onOpen).toHaveBeenCalledWith(1);
  });

  test("더하기 칸은 canAdd일 때만, 버튼 라벨은 addLabel", async () => {
    const onAdd = jest.fn();
    await render(<PhotoStrip photos={[]} canAdd onAdd={onAdd} addLabel="사진 넣기" photoLabel={photoLabel} />);
    await userEvent.press(screen.getByRole("button", { name: "사진 넣기" }));
    expect(onAdd).toHaveBeenCalledTimes(1);
    await render(<PhotoStrip photos={photos} canAdd={false} addLabel="사진 넣기" photoLabel={photoLabel} />);
    expect(screen.queryByRole("button", { name: "사진 넣기" })).toBeNull();
  });

  test("올리는 중인 칸은 PulseDots, 누르지 못한다", async () => {
    const onOpen = jest.fn();
    await render(<PhotoStrip photos={[{ url: "x", uploading: true }]} onOpen={onOpen} addLabel="더하기" photoLabel={photoLabel} />);
    expect(screen.getAllByTestId("pulse-dot", HIDDEN)).toHaveLength(3);
    await userEvent.press(screen.getByTestId("photo-cell"));
    expect(onOpen).not.toHaveBeenCalled();
  });

  test("실패한 칸은 빨간 테두리, 누르면 onRetry", async () => {
    const onRetry = jest.fn();
    await render(<PhotoStrip photos={[{ url: "x", failed: true }]} onRetry={onRetry} addLabel="더하기" photoLabel={photoLabel} />);
    expect(screen.getByTestId("photo-cell")).toHaveStyle({ borderColor: color.danger });
    await userEvent.press(screen.getByTestId("photo-cell"));
    expect(onRetry).toHaveBeenCalledWith(0);
  });

  test("도움말을 그린다", async () => {
    await render(<PhotoStrip photos={[]} help="사진이 있으면 판정이 빨라요" addLabel="더하기" photoLabel={photoLabel} />);
    expect(screen.getByText("사진이 있으면 판정이 빨라요")).toBeTruthy();
  });

  test("올리기 실패는 iOS에서 읽어 주고 이름에 상태가 담긴다", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => undefined);
    announce.mockClear();
    await render(<PhotoStrip photos={[{ url: "x", failed: true }]} onRetry={() => undefined} photoLabel={photoLabel} addLabel="더하기" />);
    expect(announce).toHaveBeenCalledWith("사진 1, failed");
    expect(screen.getByRole("button", { name: "사진 1, failed" })).toBeTruthy();
    announce.mockRestore();
  });

  test("사진 0장 안내 두 줄: 더하기 칸 옆에 글, 눌러도 onAdd (DR-89)", async () => {
    const onAdd = jest.fn();
    await render(<PhotoStrip photos={[]} canAdd onAdd={onAdd} addLabel="사진 넣기, 사진이 없어요" emptyTitle="사진을 넣어 주세요" emptyHelp="10장까지, 첫 사진이 대표" photoLabel={photoLabel} />);
    expect(screen.getByText("사진을 넣어 주세요")).toHaveStyle({ fontSize: 12, color: color.ink });
    expect(screen.getByText("10장까지, 첫 사진이 대표")).toHaveStyle({ fontSize: 12, color: color.muted });
    await userEvent.press(screen.getByRole("button", { name: "사진 넣기, 사진이 없어요" }));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  test("안내 글은 사진이 0장일 때만 (한 장이라도 있으면 없다)", async () => {
    await render(<PhotoStrip photos={photos} canAdd emptyTitle="사진을 넣어 주세요" emptyHelp="10장까지, 첫 사진이 대표" addLabel="사진 넣기" photoLabel={photoLabel} />);
    expect(screen.queryByText("사진을 넣어 주세요")).toBeNull();
  });

  test("출처 줄: 사진 줄 아래 image 아이콘과 12 muted 글, 한 덩어리로 읽는다 (DR-89)", async () => {
    await render(<PhotoStrip photos={photos} source="대화에서 보낸 사진 2장을 넣었어요" addLabel="사진 넣기" photoLabel={photoLabel} />);
    expect(screen.getByText("대화에서 보낸 사진 2장을 넣었어요")).toHaveStyle({ fontSize: 12, color: color.muted });
    expect(screen.getByTestId("photo-source").props.accessibilityLabel).toBe("대화에서 보낸 사진 2장을 넣었어요");
    expect(screen.getByTestId("icon-image", HIDDEN)).toBeTruthy();
  });
});
