// 시안 보드(Pick.dc.html)의 용이 SVG를 옮긴 것. 코드로 다시 그리지 않는다 (docs/wiki/tech/app/ui/yongi/YongiAvatar.md).
// 그림의 색은 그림 에셋이라 토큰이 아니다. 시안이 바뀌면 이 파일을 다시 뽑는다.

export type ArtNode = {
  tag: "g" | "path" | "circle" | "ellipse" | "rect";
  attrs: Record<string, string>;
  children?: ArtNode[];
};

export const ART_VIEW_BOX = "0 0 64 64";

export const SPECIES_ART: Record<"forest" | "water" | "flower" | "star", ArtNode[]> = {
  forest: [
    { tag: "g", attrs: {  }, children: [
      { tag: "g", attrs: {  }, children: [
        { tag: "path", attrs: { d: "M27 15 C21 12 20 5 25 2 C29 5 30 11 27 15 Z", fill: "#5DBB6A", stroke: "#1E2320", strokeWidth: "2", strokeLinejoin: "round" } },
        { tag: "path", attrs: { d: "M26.5 13 L25 5", stroke: "#1E2320", strokeWidth: "1", strokeLinecap: "round" } },
      ] },
      { tag: "g", attrs: {  }, children: [
        { tag: "path", attrs: { d: "M37 15 C43 12 44 5 39 2 C35 5 34 11 37 15 Z", fill: "#5DBB6A", stroke: "#1E2320", strokeWidth: "2", strokeLinejoin: "round" } },
        { tag: "path", attrs: { d: "M37.5 13 L39 5", stroke: "#1E2320", strokeWidth: "1", strokeLinecap: "round" } },
      ] },
    ] },
    { tag: "circle", attrs: { cx: "32", cy: "30", r: "16", fill: "#8FD694", stroke: "#1E2320", strokeWidth: "2" } },
    { tag: "circle", attrs: { cx: "26", cy: "29", r: "2.4", fill: "#1E2320" } },
    { tag: "circle", attrs: { cx: "38", cy: "29", r: "2.4", fill: "#1E2320" } },
    { tag: "circle", attrs: { cx: "26.8", cy: "28.2", r: "0.8", fill: "#FFFFFF" } },
    { tag: "circle", attrs: { cx: "38.8", cy: "28.2", r: "0.8", fill: "#FFFFFF" } },
    { tag: "ellipse", attrs: { cx: "21.5", cy: "34", rx: "2.8", ry: "1.7", fill: "#FF9E9E" } },
    { tag: "ellipse", attrs: { cx: "42.5", cy: "34", rx: "2.8", ry: "1.7", fill: "#FF9E9E" } },
    { tag: "path", attrs: { d: "M30 34.5 Q32 36.5 34 34.5", fill: "none", stroke: "#1E2320", strokeWidth: "1.6", strokeLinecap: "round" } },
    { tag: "path", attrs: { d: "M8 38 L14 33 L20 38 L26 33 L32 38 L38 33 L44 38 L50 33 L56 38 C56 52 46 60 32 60 C18 60 8 52 8 38 Z", fill: "#FFFDF6", stroke: "#1E2320", strokeWidth: "2", strokeLinejoin: "round" } },
  ],
  water: [
    { tag: "g", attrs: {  }, children: [
      { tag: "path", attrs: { d: "M18 25 L7 18 L11 28 L7 37 L18 33 Z", fill: "#6FB8E0", stroke: "#1E2320", strokeWidth: "2", strokeLinejoin: "round" } },
      { tag: "path", attrs: { d: "M46 25 L57 18 L53 28 L57 37 L46 33 Z", fill: "#6FB8E0", stroke: "#1E2320", strokeWidth: "2", strokeLinejoin: "round" } },
    ] },
    { tag: "circle", attrs: { cx: "32", cy: "30", r: "16", fill: "#9AD3F0", stroke: "#1E2320", strokeWidth: "2" } },
    { tag: "g", attrs: {  }, children: [
      { tag: "path", attrs: { d: "M32 15 C34.2 18.5 35.2 20 35.2 21.6 A3.2 3.2 0 0 1 28.8 21.6 C28.8 20 29.8 18.5 32 15 Z", fill: "#FFFFFF", stroke: "#1E2320", strokeWidth: "1.3", strokeLinejoin: "round" } },
    ] },
    { tag: "circle", attrs: { cx: "26", cy: "29", r: "2.4", fill: "#1E2320" } },
    { tag: "circle", attrs: { cx: "38", cy: "29", r: "2.4", fill: "#1E2320" } },
    { tag: "circle", attrs: { cx: "26.8", cy: "28.2", r: "0.8", fill: "#FFFFFF" } },
    { tag: "circle", attrs: { cx: "38.8", cy: "28.2", r: "0.8", fill: "#FFFFFF" } },
    { tag: "ellipse", attrs: { cx: "21.5", cy: "34", rx: "2.8", ry: "1.7", fill: "#FF9E9E" } },
    { tag: "ellipse", attrs: { cx: "42.5", cy: "34", rx: "2.8", ry: "1.7", fill: "#FF9E9E" } },
    { tag: "path", attrs: { d: "M30 34.5 Q32 36.5 34 34.5", fill: "none", stroke: "#1E2320", strokeWidth: "1.6", strokeLinecap: "round" } },
    { tag: "path", attrs: { d: "M8 38 L14 33 L20 38 L26 33 L32 38 L38 33 L44 38 L50 33 L56 38 C56 52 46 60 32 60 C18 60 8 52 8 38 Z", fill: "#FFFDF6", stroke: "#1E2320", strokeWidth: "2", strokeLinejoin: "round" } },
  ],
  flower: [
    { tag: "g", attrs: {  }, children: [
      { tag: "circle", attrs: { cx: "19", cy: "18", r: "6", fill: "#F49AB2", stroke: "#1E2320", strokeWidth: "2" } },
      { tag: "circle", attrs: { cx: "45", cy: "18", r: "6", fill: "#F49AB2", stroke: "#1E2320", strokeWidth: "2" } },
    ] },
    { tag: "circle", attrs: { cx: "32", cy: "30", r: "16", fill: "#F7B7C8", stroke: "#1E2320", strokeWidth: "2" } },
    { tag: "g", attrs: {  }, children: [
      { tag: "g", attrs: { fill: "#FFFFFF", stroke: "#1E2320", strokeWidth: "1.3" }, children: [
        { tag: "circle", attrs: { cx: "32", cy: "10.4", r: "2.6" } },
        { tag: "circle", attrs: { cx: "35.2", cy: "12.8", r: "2.6" } },
        { tag: "circle", attrs: { cx: "34", cy: "16.4", r: "2.6" } },
        { tag: "circle", attrs: { cx: "30", cy: "16.4", r: "2.6" } },
        { tag: "circle", attrs: { cx: "28.8", cy: "12.8", r: "2.6" } },
      ] },
      { tag: "circle", attrs: { cx: "32", cy: "13.8", r: "2", fill: "#FFD15C", stroke: "#1E2320", strokeWidth: "1.3" } },
    ] },
    { tag: "circle", attrs: { cx: "26", cy: "29", r: "2.4", fill: "#1E2320" } },
    { tag: "circle", attrs: { cx: "38", cy: "29", r: "2.4", fill: "#1E2320" } },
    { tag: "circle", attrs: { cx: "26.8", cy: "28.2", r: "0.8", fill: "#FFFFFF" } },
    { tag: "circle", attrs: { cx: "38.8", cy: "28.2", r: "0.8", fill: "#FFFFFF" } },
    { tag: "ellipse", attrs: { cx: "21.5", cy: "34", rx: "2.8", ry: "1.7", fill: "#FF9E9E" } },
    { tag: "ellipse", attrs: { cx: "42.5", cy: "34", rx: "2.8", ry: "1.7", fill: "#FF9E9E" } },
    { tag: "path", attrs: { d: "M30 34.5 Q32 36.5 34 34.5", fill: "none", stroke: "#1E2320", strokeWidth: "1.6", strokeLinecap: "round" } },
    { tag: "path", attrs: { d: "M8 38 L14 33 L20 38 L26 33 L32 38 L38 33 L44 38 L50 33 L56 38 C56 52 46 60 32 60 C18 60 8 52 8 38 Z", fill: "#FFFDF6", stroke: "#1E2320", strokeWidth: "2", strokeLinejoin: "round" } },
  ],
  star: [
    { tag: "circle", attrs: { cx: "32", cy: "30", r: "16", fill: "#C9B8F2", stroke: "#1E2320", strokeWidth: "2" } },
    { tag: "g", attrs: {  }, children: [
      { tag: "path", attrs: { d: "M32 3 L33.76 7.57 L38.66 7.84 L34.85 10.93 L36.11 15.66 L32 13 L27.89 15.66 L29.15 10.93 L25.34 7.84 L30.24 7.57 Z", fill: "#FFD15C", stroke: "#1E2320", strokeWidth: "2", strokeLinejoin: "round" } },
      { tag: "path", attrs: { d: "M49 13 L49.8 15 L51.8 15.2 L50.3 16.5 L50.8 18.5 L49 17.4 L47.2 18.5 L47.7 16.5 L46.2 15.2 L48.2 15 Z", fill: "#FFD15C" } },
      { tag: "path", attrs: { d: "M15 15 L15.5 16.3 L16.8 16.4 L15.8 17.2 L16.1 18.5 L15 17.8 L13.9 18.5 L14.2 17.2 L13.2 16.4 L14.5 16.3 Z", fill: "#FFD15C" } },
    ] },
    { tag: "circle", attrs: { cx: "26", cy: "29", r: "2.4", fill: "#1E2320" } },
    { tag: "circle", attrs: { cx: "38", cy: "29", r: "2.4", fill: "#1E2320" } },
    { tag: "circle", attrs: { cx: "26.8", cy: "28.2", r: "0.8", fill: "#FFFFFF" } },
    { tag: "circle", attrs: { cx: "38.8", cy: "28.2", r: "0.8", fill: "#FFFFFF" } },
    { tag: "ellipse", attrs: { cx: "21.5", cy: "34", rx: "2.8", ry: "1.7", fill: "#FF9E9E" } },
    { tag: "ellipse", attrs: { cx: "42.5", cy: "34", rx: "2.8", ry: "1.7", fill: "#FF9E9E" } },
    { tag: "path", attrs: { d: "M30 34.5 Q32 36.5 34 34.5", fill: "none", stroke: "#1E2320", strokeWidth: "1.6", strokeLinecap: "round" } },
    { tag: "path", attrs: { d: "M8 38 L14 33 L20 38 L26 33 L32 38 L38 33 L44 38 L50 33 L56 38 C56 52 46 60 32 60 C18 60 8 52 8 38 Z", fill: "#FFFDF6", stroke: "#1E2320", strokeWidth: "2", strokeLinejoin: "round" } },
  ],
};
