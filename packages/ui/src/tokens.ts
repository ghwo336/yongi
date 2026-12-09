// 생성 파일. 손으로 고치지 않는다.
// 원본: design/tokens.json (디자인 세션이 고친다). 다시 만들기: pnpm ui:tokens

export const color = {
  ink: "#1E2320",
  muted: "#5D6660",
  line: "#E6E8EB",
  surface: "#F2F3F5",
  bg: "#FFFFFF",
  danger: "#B42318",
  good: "#1E7A4C",
  goodTint: "#E4F1EA",
  dashed: "#D5D9DE",
  switchOff: "#C9CDD2",
  chevron: "#A3A9B0",
  scrim: "rgba(30,35,32,0.42)",
  usageTrack: "#DCDFE3",
  black: "#000000",
  pressOverlay: "rgba(30,35,32,0.06)",
  skeleton: "#E9EBEE",
  photoWait: "#EEF0F2",
} as const;

export const species = {
  forest: {
    accent: "#2E7D4F",
    accentTint: "#E3F1E8",
  },
  water: {
    accent: "#1F6A93",
    accentTint: "#E1EEF6",
  },
  flower: {
    accent: "#B03A64",
    accentTint: "#FBE6EE",
  },
  star: {
    accent: "#5F47A8",
    accentTint: "#ECE8F7",
  },
} as const;

export const font = {
  family: "IBM Plex Sans KR",
  weights: [400, 500, 600, 700],
  familyByWeight: {
    "400": "IBM Plex Sans KR",
    "500": "IBM Plex Sans KR 500",
    "600": "IBM Plex Sans KR 600",
    "700": "IBM Plex Sans KR 700",
  },
  tabularNumbers: true,
} as const;

export const fontSize = {
  title1: 26,
  title2: 24,
  title3: 22,
  header: 17,
  body: 15,
  sub: 14,
  sub2: 13,
  small: 12,
  block: 16,
  meName: 20,
  display28: 28,
  display30: 30,
  display32: 32,
  display34: 34,
} as const;

export const lineHeight = {
  body: 22,
  titleMin: 32,
  titleMax: 34,
  tight: 18,
  sub: 20,
  sub2: 21,
  relaxed: 23,
  display30: 38,
  display34: 44,
} as const;

export const radius = {
  bubble: 20,
  card: 20,
  cardInner: 15,
  iconBox: 12,
  pill: 22,
  block: 26,
  sheetTop: 28,
  tabItem: 22,
  tabBar: 26,
  input: 26,
  field: 14,
  fieldLg: 16,
  panel: 18,
  notice: 22,
  handoff: 16,
  checkRow: 12,
  helpBar: 24,
  iconBoxLg: 14,
} as const;

export const size = {
  pillHeight: 44,
  blockHeight: 52,
  inputHeight: 52,
  tabItem: [48, 44],
  touchMin: 44,
  pillSm: 36,
  pillMd: 44,
  pillLg: 50,
  blockSheetHeight: 54,
  iconBox: [36, 40, 44],
  yongi: [20, 24, 36, 56, 64, 72, 76, 80, 88, 120],
  icon: [13, 14, 15, 16, 18, 20, 21, 22, 24, 26],
  switch: [52, 32],
  switchHandle: 26,
  menuRow: 50,
  yongiBg: [112, 120],
  iconBoxLg: 48,
} as const;

export const space = {
  screenChat: 16,
  screenList: 20,
  screenOnboarding: 24,
  chatUnit: 16,
  scale: [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 24, 34],
} as const;

export const shadow = {
  tabBar: {
    offsetX: 0.0,
    offsetY: 4.0,
    blur: 16.0,
    color: "rgba(30,35,32,0.08)",
  },
  input: {
    offsetX: 0.0,
    offsetY: 2.0,
    blur: 10.0,
    color: "rgba(30,35,32,0.06)",
  },
  helpBar: {
    offsetX: 0.0,
    offsetY: -4.0,
    blur: 16.0,
    color: "rgba(30,35,32,0.08)",
  },
} as const;

export const motion = {
  pulse: {
    from: 0.25,
    to: 1,
    durationMs: 1200,
    reducedMotionOpacity: 0.6,
  },
  press: {
    scale: 0.97,
    inMs: 100,
    outMs: 150,
  },
  fold: {
    fadeMs: 100,
    swapMs: 150,
    heightMs: 200,
  },
  skeleton: {
    from: 0.5,
    to: 1,
    durationMs: 1200,
    reducedMotionOpacity: 0.6,
    minVisibleMs: 500,
    delayMs: 300,
  },
} as const;

export const opacity = {
  switchOff: 0.4,
  dimYongi: 0.55,
  pressed: 0.6,
  backDisabled: 0.4,
} as const;

export const elevation = {
  tabBar: 3,
  input: 1,
  card: 0,
  sheet: 8,
} as const;

export type SpeciesKey = keyof typeof species;
export type ColorKey = keyof typeof color;
/** 종 강조색 이름 (종별 테마가 정한다) */
export type AccentKey = keyof (typeof species)[SpeciesKey];
export type ColorToken = ColorKey | AccentKey;
