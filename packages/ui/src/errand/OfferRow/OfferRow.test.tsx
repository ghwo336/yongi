import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { fontSize } from "../../tokens";
import { OfferRow } from "./OfferRow";

describe("OfferRow", () => {
  test("금액 있음: 이름, 부가 설명, 금액이 한 덩어리로 읽힌다", async () => {
    await render(<OfferRow icon="flower" title="작약 꽃다발" sub="내일 오전 도착" price="62,000원" />);
    expect(screen.getByLabelText("작약 꽃다발, 내일 오전 도착, 62,000원")).toBeTruthy();
    expect(screen.getByText("62,000원")).toBeTruthy();
    expect(screen.getByText("내일 오전 도착")).toHaveStyle({ fontSize: fontSize.small });
    expect(screen.getByTestId("icon-box", HIDDEN)).toHaveStyle({ width: 44, height: 44 });
  });

  test("금액 없음, 출처 있음: 상자 40, 출처가 아래에", async () => {
    await render(<OfferRow icon="reserve" iconSize={40} title="팀 송년회" sub="12월 4일" note="구글 캘린더에서 봤어용" />);
    expect(screen.queryByText("62,000원")).toBeNull();
    expect(screen.getByText("구글 캘린더에서 봤어용")).toBeTruthy();
    expect(screen.getByText("12월 4일")).toHaveStyle({ fontSize: fontSize.sub2 });
    expect(screen.getByTestId("icon-box", HIDDEN)).toHaveStyle({ width: 40 });
  });

  test("사진이 있으면 아이콘 상자 대신 사진 44", async () => {
    await render(<OfferRow icon="tag" title="에어팟" photo={{ url: "https://example.com/a.jpg" }} />);
    expect(screen.getByTestId("offer-row-photo", HIDDEN)).toHaveStyle({ width: 44, height: 44, borderRadius: 12 });
    expect(screen.queryByTestId("icon-box", HIDDEN)).toBeNull();
  });
});
