import { Children, Fragment } from "react";
import type { ReactNode } from "react";
import { View } from "react-native";
import { styles } from "./ListGroup.styles";

export type ListGroupProps = {
  children: ReactNode;
};

/** 회색 둥근 카드 안 행 묶음. 행 사이에 줄을 긋는다. */
export function ListGroup({ children }: ListGroupProps) {
  const rows = Children.toArray(children);
  return (
    <View testID="list-group" accessibilityRole="list" style={styles.group}>
      {rows.map((row, index) => (
        <Fragment key={index}>
          {index > 0 ? <View testID="list-group-separator" style={styles.separator} /> : null}
          {row}
        </Fragment>
      ))}
    </View>
  );
}
