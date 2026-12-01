// 시안 보드(OrderDone.dc.html)의 표정 셋 입 모양 (3 = 좋아, 2 = 그저 그래, 1 = 별로, order-done.md). 코드로 다시 그리지 않는다 (docs/wiki/tech/app/ui/yongi/FaceRating.md).
// 종마다 얼굴 자리(눈, 볼, 입)가 같아서 종 그림의 기본 입을 이 입으로 바꿔 얹는다.
import { SPECIES_ART } from "../YongiAvatar/YongiAvatar.art";
import type { ArtNode } from "../YongiAvatar/YongiAvatar.art";
import type { Species } from "@yongi/shared";

type Face = 1 | 2 | 3;

const MOUTH: Record<Face, ArtNode> = {
  3: { tag: "path", attrs: { d: "M29.6 31.4 H34.4 Q34.2 35 32 35 Q29.8 35 29.6 31.4 Z", fill: "#1E2320", stroke: "#1E2320", strokeWidth: "0.8", strokeLinejoin: "round" } },
  2: { tag: "path", attrs: { d: "M29.8 33 H34.2", fill: "none", stroke: "#1E2320", strokeWidth: "1.8", strokeLinecap: "round" } },
  1: { tag: "path", attrs: { d: "M29.6 34.4 Q32 31 34.4 34.4", fill: "none", stroke: "#1E2320", strokeWidth: "1.8", strokeLinecap: "round" } },
};

/** 종 그림의 기본 입 (YongiAvatar.art.ts) */
const DEFAULT_MOUTH_D = "M30 34.5 Q32 36.5 34 34.5";

export function faceArt(species: Species, face: Face): ArtNode[] {
  return SPECIES_ART[species].map((node) => (node.tag === "path" && node.attrs["d"] === DEFAULT_MOUTH_D ? MOUTH[face] : node));
}
