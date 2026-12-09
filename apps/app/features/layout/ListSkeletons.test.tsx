import { render, screen } from "@testing-library/react-native";
import { color, radius } from "@yongi/ui";
import { DetailSkeleton, ErrandListSkeleton, MarketListSkeleton, ServiceListSkeleton } from "./ListSkeletons";

const blocks = () => screen.getAllByTestId("skeleton", { hidden: true });
const sizes = () => blocks().map((block) => {
  const style = Object.assign({}, ...[block.props.style].flat(Infinity).filter(Boolean)) as { width: number | string; height: number; borderRadius: number };
  return [style.width, style.height, style.borderRadius];
});

describe("뼈대 값은 보드 정본 (DR-92)", () => {
  it("심부름: 줄 6개, 줄 위아래 12 (실제 ErrandRow)", async () => {
    await render(<ErrandListSkeleton />);
    expect(blocks()).toHaveLength(30);
    expect(screen.getAllByTestId("errand-skeleton-row")[0]).toHaveStyle({ paddingVertical: 12, gap: 12 });
  });

  it("내 중고 거래: 사진 56 모서리 12, 글 140x12와 100x10, 상태 44x12, 5줄", async () => {
    await render(<MarketListSkeleton />);
    expect(sizes().slice(0, 4)).toEqual([[56, 56, 12], [140, 12, 6], [100, 10, 6], [44, 12, 6]]);
    expect(blocks()).toHaveLength(20);
  });

  it("연결된 서비스: 아이콘 40 모서리 12, 글 120x12와 150x10, 버튼 56x34 모서리 17, 묶음 3줄과 2줄", async () => {
    await render(<ServiceListSkeleton />);
    const all = sizes();
    expect(all.slice(1, 6)).toEqual([[40, 40, 12], [120, 12, 6], [150, 10, 6], [56, 34, 17], [40, 40, 12]]);
    expect(all.filter((size) => size[0] === 56 && size[1] === 34)).toHaveLength(5);
    expect(all.filter((size) => size[0] === 180)).toHaveLength(0);
  });

  it("상세: 위 아이콘 56 모서리 16, 제목 160x16, 부제 110x11, 판(모서리 20) 안 70x11과 90x11 네 줄, 아래 버튼 높이 54", async () => {
    await render(<DetailSkeleton />);
    expect(sizes()).toEqual([
      [56, 56, 16],
      [160, 16, 6],
      [110, 11, 6],
      ...Array.from({ length: 4 }, () => [[70, 11, 6], [90, 11, 6]]).flat(),
      ["100%", 54, 27],
    ]);
    expect(screen.getByTestId("detail-skeleton-panel").parent).toHaveStyle({ paddingHorizontal: 20 });
    expect(screen.getByTestId("detail-skeleton-panel")).toHaveStyle({ backgroundColor: color.surface, borderRadius: radius.card });
  });
});
