import { Children, Fragment } from "react";
import type { ReactNode } from "react";
import { View } from "react-native";
import { RowCornersContext } from "../../press";
import { radius } from "../../tokens";
import { s16 } from "../../scale";
import { styles } from "./ListGroup.styles";

export type ListGroupProps = {
  children: ReactNode;
};

/**
 * 회색 둥근 카드 안 행 묶음. 행 사이에 줄을 긋는다. 바깥은 overflow hidden.
 * 눌리는 줄(PressableRow)에 덮개 모서리를 알려 준다 (DR-92): 첫 줄 위 두 모서리, 끝 줄 아래 두 모서리가 묶음 모서리, 한 줄뿐이면 네 모서리 모두.
 */
export function ListGroup({ children }: ListGroupProps) {
  const rows = Children.toArray(children);
  return (
    <View testID="list-group" accessibilityRole="list" style={styles.group}>
      {rows.map((row, index) => (
        <Fragment key={index}>
          {index > 0 ? <View testID="list-group-separator" style={styles.separator} /> : null}
          <RowCornersContext.Provider value={{ top: index === 0 ? radius.card : 0, bottom: index === rows.length - 1 ? radius.card : 0, inset: s16 }}>{row}</RowCornersContext.Provider>
        </Fragment>
      ))}
    </View>
  );
}
