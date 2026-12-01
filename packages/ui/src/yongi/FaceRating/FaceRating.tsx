import { Pressable, View } from "react-native";
import Svg from "react-native-svg";
import type { Species } from "@yongi/shared";
import { Text } from "../../Text";
import { ART_VIEW_BOX } from "../YongiAvatar/YongiAvatar.art";
import { renderArtNode } from "../YongiAvatar/YongiAvatar.render";
import { faceArt } from "./FaceRating.art";
import { FACE, styles } from "./FaceRating.styles";

type Face = 1 | 2 | 3;

export type FaceRatingProps = {
  species: Species;
  items: { face: Face; label: string }[];
  onPick: (face: Face) => void;
  busyFace?: Face;
  disabled?: boolean;
};

/** 용이 얼굴 셋(좋아, 그저 그래, 별로) 고르기. 하나가 진행 중이면 나머지는 눌리지 않는다. */
export function FaceRating({ species, items, onPick, busyFace, disabled }: FaceRatingProps) {
  return (
    <View testID="face-rating" accessibilityRole="radiogroup" style={styles.row}>
      {items.map((item) => {
        const busy = busyFace === item.face;
        const inactive = Boolean(disabled) || busyFace !== undefined;
        return (
          <Pressable
            key={item.face}
            accessibilityRole="radio"
            accessibilityLabel={item.label}
            accessibilityState={{ checked: false, disabled: inactive, busy }}
            disabled={inactive}
            onPress={inactive ? undefined : () => onPick(item.face)}
            style={styles.tile}
          >
            <Svg width={FACE} height={FACE} viewBox={ART_VIEW_BOX} accessible={false}>
              {faceArt(species, item.face).map((node, index) => renderArtNode(node, index))}
            </Svg>
            <Text style={styles.label}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
