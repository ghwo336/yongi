import type { ReactElement } from "react";
import { Circle, Ellipse, G, Path, Rect } from "react-native-svg";
import type { ArtNode } from "./YongiAvatar.art";

const SHAPES = { g: G, path: Path, circle: Circle, ellipse: Ellipse, rect: Rect } as const;

/** 그림 에셋 노드 하나를 SVG 요소로. 표정을 얹는 FaceRating도 같이 쓴다. */
export function renderArtNode(node: ArtNode, key: number): ReactElement {
  const Shape = SHAPES[node.tag] as unknown as (props: Record<string, unknown>) => ReactElement;
  return (
    <Shape key={key} {...node.attrs}>
      {node.children?.map((child, index) => renderArtNode(child, index))}
    </Shape>
  );
}
