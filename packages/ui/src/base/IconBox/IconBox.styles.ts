import { StyleSheet } from "react-native";
import { radius } from "../../tokens";

export const ICON_IN_BOX = 20;

export const styles = StyleSheet.create({
  box: {
    borderRadius: radius.iconBox,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
});
