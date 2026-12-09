import { render, screen } from "@testing-library/react-native";
import { useEffect } from "react";
import { Text } from "react-native";
import { species } from "../../tokens";
import { CardFlash } from "./CardFlash";
import { FLASH_BORDER, FLASH_MS } from "./CardFlash.styles";

describe("CardFlash", () => {
  test("꺼져 있으면 테두리 없이 카드만 그린다", async () => {
    await render(
      <CardFlash on={false}>
        <Text>카드</Text>
      </CardFlash>,
    );
    expect(screen.getByText("카드")).toBeTruthy();
    expect(screen.queryByTestId("card-flash-frame")).toBeNull();
  });

  test("카드 폭만큼만 차지한다 (테두리가 카드 가장자리에 붙는다)", async () => {
    await render(
      <CardFlash on>
        <Text>카드</Text>
      </CardFlash>,
    );
    expect(screen.getByTestId("card-flash")).toHaveStyle({ alignSelf: "flex-start", maxWidth: "100%" });
  });

  test("켜면 꽃색 테두리 2, 모서리 20 (DR-93). 눌림을 가로채지 않는다", async () => {
    await render(
      <CardFlash on>
        <Text>카드</Text>
      </CardFlash>,
    );
    const frame = screen.getByTestId("card-flash-frame", { includeHiddenElements: true });
    expect(frame).toHaveStyle({ borderWidth: 2, borderRadius: 20, borderColor: species.flower.accent });
    expect(frame.props.pointerEvents).toBe("none");
    expect(FLASH_BORDER).toBe(2);
    expect(FLASH_MS).toBe(1000);
  });

  test("켜고 꺼도 카드는 다시 만들어지지 않는다 (같은 나무라 안의 상태가 남는다)", async () => {
    let mounted = 0;
    function Probe() {
      useEffect(() => {
        mounted += 1;
      }, []);
      return <Text>카드</Text>;
    }
    const view = await render(
      <CardFlash on={false}>
        <Probe />
      </CardFlash>,
    );
    await view.rerender(
      <CardFlash on>
        <Probe />
      </CardFlash>,
    );
    await view.rerender(
      <CardFlash on={false}>
        <Probe />
      </CardFlash>,
    );
    expect(mounted).toBe(1);
  });
});
