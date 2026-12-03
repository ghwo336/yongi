import { render } from "@testing-library/react-native";
import { emitTabRepress, useTabRepress } from "./tab-press";

function Listener({ onPress }: { onPress: () => void }) {
  useTabRepress("me", onPress);
  return null;
}

describe("탭 다시 누름", () => {
  it("같은 탭의 듣는 쪽만 부르고, 화면이 사라지면 더 부르지 않는다", async () => {
    const onPress = jest.fn();
    const view = await render(<Listener onPress={onPress} />);
    emitTabRepress("perms");
    expect(onPress).not.toHaveBeenCalled();
    emitTabRepress("me");
    expect(onPress).toHaveBeenCalledTimes(1);
    await view.unmount();
    emitTabRepress("me");
    expect(onPress).toHaveBeenCalledTimes(1);
  });
});
