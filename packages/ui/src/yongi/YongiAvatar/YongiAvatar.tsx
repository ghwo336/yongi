import type { ReactElement } from "react";
import { View } from "react-native";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";
import type { Species } from "@yongi/shared";
import { useYongiTheme } from "../../base/theme";
import { ART_VIEW_BOX, SPECIES_ART } from "./YongiAvatar.art";
import type { ArtNode } from "./YongiAvatar.art";
import { DIM_OPACITY, RING_ART_RATIO, SURFACE_RATIO, TINT_RATIO, styles } from "./YongiAvatar.styles";

export type YongiAvatarProps = {
  species: Species;
  size: 20 | 24 | 36 | 56 | 64 | 76 | 88 | 120;
  backdrop?: "none" | "ring" | "surface" | "tint";
  dim?: boolean;
};

const SHAPES = { g: G, path: Path, circle: Circle, ellipse: Ellipse, rect: Rect } as const;

function renderNode(node: ArtNode, key: number): ReactElement {
  const Shape = SHAPES[node.tag] as unknown as (props: Record<string, unknown>) => ReactElement;
  return (
    <Shape key={key} {...node.attrs}>
      {node.children?.map((child, index) => renderNode(child, index))}
    </Shape>
  );
}

/** 용이 그림. 시안에서 옮긴 SVG 에셋을 그린다 (표정 변형 없음). 장식이라 라벨은 쓰는 쪽이 감싸서 준다. */
export function YongiAvatar({ species, size, backdrop = "none", dim }: YongiAvatarProps) {
  const theme = useYongiTheme();
  const art = backdrop === "ring" ? Math.round(size * RING_ART_RATIO) : size;
  const outer =
    backdrop === "ring"
      ? size
      : backdrop === "tint"
        ? Math.round(size * TINT_RATIO)
        : backdrop === "surface"
          ? Math.round(size * SURFACE_RATIO)
          : size;
  const picture = (
    <Svg width={art} height={art} viewBox={ART_VIEW_BOX} accessible={false}>
      {SPECIES_ART[species].map((node, index) => renderNode(node, index))}
    </Svg>
  );
  const opacity = dim ? { opacity: DIM_OPACITY } : null;
  if (backdrop === "none") {
    return (
      <View testID="yongi-avatar" accessible={false} style={opacity}>
        {picture}
      </View>
    );
  }
  return (
    <View
      testID="yongi-avatar"
      accessible={false}
      style={[
        styles.disc,
        backdrop === "ring" ? styles.ring : null,
        backdrop === "surface" ? styles.surface : null,
        backdrop === "tint" ? { backgroundColor: theme.accentTint } : null,
        { width: outer, height: outer, borderRadius: outer / 2 },
        opacity,
      ]}
    >
      {picture}
    </View>
  );
}
