import type { ReactElement } from "react";
import { Circle, Path, Rect } from "react-native-svg";
import type { IconName } from "@yongi/shared";

/**
 * 선 아이콘 그림. 시안 보드의 SVG(viewBox 24)에서 뽑은 것만 둔다.
 * `Record<IconName, ...>` 이라 shared 목록에 이름이 늘면 여기서 타입 오류가 난다.
 * reserve는 시안에서 calendar와 같은 그림이다 (확인 필요: 디자인 세션).
 */
const calendar = (): ReactElement => (
  <>
    <Rect x="4" y="5.5" width="16" height="14" rx="2.5" />
    <Path d="M8 3.5v4M16 3.5v4M4 10h16" />
  </>
);

const cameraShape = (): ReactElement => (
  <>
    <Path d="M4 8h3l1.5-2.5h7L17 8h3a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z" />
    <Circle cx="12" cy="13" r="3.5" />
  </>
);

export const ICON_PATHS: Record<IconName, () => ReactElement> = {
  back: () => <Path d="M15 5 8 12l7 7" />,
  chevron: () => <Path d="M9 6l6 6-6 6" />,
  menu: () => <Path d="M5 9h14M5 15h14" />,
  mic: () => (
    <>
      <Rect x="9" y="3" width="6" height="11" rx="3" />
      <Path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </>
  ),
  send: () => <Path d="M12 19V5M6 11l6-6 6 6" />,
  pause: () => <Path d="M9 6v12M15 6v12" />,
  help: () => (
    <>
      <Circle cx="12" cy="12" r="8.5" />
      <Path d="M9.8 9.6a2.3 2.3 0 0 1 4.4.9c0 1.6-2.2 1.9-2.2 3.4M12 17h.01" />
    </>
  ),
  calendar,
  plug: () => (
    <>
      <Rect x="7" y="3" width="10" height="7" rx="2" />
      <Path d="M12 10v4M9 14h6v2a3 3 0 0 1-6 0z" />
    </>
  ),
  logout: () => (
    <>
      <Path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
      <Path d="M10 16l-4-4 4-4M6 12h9" />
    </>
  ),
  trash: () => <Path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" />,
  clock: () => (
    <>
      <Circle cx="12" cy="12" r="8.5" />
      <Path d="M12 7.5V12l3 2" />
    </>
  ),
  bagPlus: () => (
    <>
      <Path d="M8 7c0-2 1.8-3 4-3s4 1 4 3" />
      <Path d="M5.5 9.5C5.5 8 6.7 7 8 7h8c1.3 0 2.5 1 2.5 2.5L20 18a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18z" />
      <Path d="M12 11.5v5M10 13.5h4" />
    </>
  ),
  reserve: calendar,
  order: () => (
    <>
      <Path d="M5 8h14l-1 12H6z" />
      <Path d="M9 8V6.5a3 3 0 0 1 6 0V8" />
    </>
  ),
  subscribe: () => (
    <>
      <Path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z" />
      <Path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16" />
      <Path d="M9 3.5v2.5M12 3.5v2.5" />
    </>
  ),
  flower: () => (
    <>
      <Circle cx="12" cy="9" r="3" />
      <Path d="M12 12v8M12 16c-2-2-4.5-2-6-1M12 16c2-2 4.5-2 6-1" />
    </>
  ),
  train: () => (
    <>
      <Rect x="6" y="3.5" width="12" height="13" rx="3" />
      <Path d="M6 10h12M9 20l-1.5 1.5M15 20l1.5 1.5M9.5 13.5h.01M14.5 13.5h.01" />
    </>
  ),
  bus: () => (
    <>
      <Rect x="5" y="4" width="14" height="13" rx="3" />
      <Path d="M5 11h14M8 20v-3M16 20v-3" />
    </>
  ),
  mail: () => (
    <>
      <Rect x="3.5" y="5.5" width="17" height="13" rx="2.5" />
      <Path d="m4.5 7 7.5 6 7.5-6" />
    </>
  ),
  phone: () => (
    <Path d="M6.5 4h3l1.5 4-2 1.5a10 10 0 0 0 5.5 5.5l1.5-2 4 1.5v3a2 2 0 0 1-2 2A15 15 0 0 1 4.5 6a2 2 0 0 1 2-2z" />
  ),
  wallet: () => (
    <>
      <Rect x="3.5" y="6" width="17" height="13" rx="3" />
      <Path d="M16 12.5h1.5M3.5 9.5h17" />
    </>
  ),
  idCard: () => (
    <>
      <Rect x="3.5" y="5" width="17" height="14" rx="3" />
      <Circle cx="9" cy="11" r="2" />
      <Path d="M6 16c.6-1.6 1.7-2.4 3-2.4s2.4.8 3 2.4M14.5 10h3M14.5 13.5h3" />
    </>
  ),
  swap: () => <Path d="M7 7h11l-3-3M17 17H6l3 3" />,
  bell: () => (
    <>
      <Path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z" />
      <Path d="M10 20.5a2 2 0 0 0 4 0" />
    </>
  ),
  link: () => (
    <>
      <Path d="M10 14a4 4 0 0 0 5.7 0l2.8-2.8a4 4 0 0 0-5.7-5.7L11.5 6.8" />
      <Path d="M14 10a4 4 0 0 0-5.7 0l-2.8 2.8a4 4 0 0 0 5.7 5.7l1.3-1.3" />
    </>
  ),
  shield: () => <Path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6z" />,
  check: () => <Path d="M5 12.5l4.5 4.5L19 7.5" />,
  info: () => (
    <>
      <Circle cx="12" cy="12" r="8.5" />
      <Path d="M12 11v5M12 8h.01" />
    </>
  ),
  offline: () => (
    <>
      <Path d="M4 9.5a12 12 0 0 1 16 0M7 13a7.5 7.5 0 0 1 10 0M10 16.5a3 3 0 0 1 4 0" />
      <Path d="M4 4l16 16" />
    </>
  ),
  errands: () => (
    <>
      <Path d="M8 7c0-2 1.8-3 4-3s4 1 4 3" />
      <Path d="M5.5 9.5C5.5 8 6.7 7 8 7h8c1.3 0 2.5 1 2.5 2.5L20 18a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18z" />
    </>
  ),
  chat: () => (
    <Path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 3.5V17A2.5 2.5 0 0 1 4 14.5z" />
  ),
  peers: () => (
    <>
      <Path d="M3 6.5A2.5 2.5 0 0 1 5.5 4h8A2.5 2.5 0 0 1 16 6.5v5a2.5 2.5 0 0 1-2.5 2.5H8l-3.5 3v-3A2.5 2.5 0 0 1 3 11.5z" />
      <Path d="M19 9.5a2 2 0 0 1 2 2v4.5a2 2 0 0 1-2 2v2.5l-3-2.5h-4.5a2 2 0 0 1-2-2" />
    </>
  ),
  me: () => (
    <>
      <Circle cx="12" cy="8.5" r="3.5" />
      <Path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
    </>
  ),
  lock: () => (
    <>
      <Rect x="5" y="10.5" width="14" height="10" rx="2.5" />
      <Path d="M8.5 10.5V8a3.5 3.5 0 0 1 7 0v2.5" />
    </>
  ),
  tag: () => (
    <>
      <Path d="M3.5 12.2V5.5a2 2 0 0 1 2-2h6.7l8.3 8.3-8.7 8.7z" />
      <Circle cx="8" cy="8" r="1.3" />
    </>
  ),
  star: () => <Path d="M12 3.8l2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z" />,
  plus: () => <Path d="M12 6v12M6 12h12" />,
  book: () => (
    <>
      <Path d="M5 4.5h10.5a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z" />
      <Path d="M5 17a3 3 0 0 1 3-3h10.5" />
    </>
  ),
  settings: () => (
    <>
      <Circle cx="12" cy="12" r="3" />
      <Path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
    </>
  ),
  search: () => (
    <>
      <Circle cx="11" cy="11" r="6.5" />
      <Path d="m20 20-4.2-4.2" />
    </>
  ),
  person: () => (
    <>
      <Circle cx="12" cy="8.5" r="3.5" />
      <Path d="M5 20c.8-3.6 3.6-5.5 7-5.5s6.2 1.9 7 5.5" />
    </>
  ),
  heart: () => <Path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z" />,
  people: () => (
    <>
      <Circle cx="9" cy="9" r="3.2" />
      <Path d="M3.5 19c.6-3 2.8-4.6 5.5-4.6s4.9 1.6 5.5 4.6" />
      <Path d="M15.5 6.2a3 3 0 0 1 0 5.6M17.5 14.6c1.6.6 2.7 2 3 4.4" />
    </>
  ),
  pin: () => (
    <>
      <Path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z" />
      <Circle cx="12" cy="10" r="2.3" />
    </>
  ),
  repeat: () => (
    <>
      <Path d="M17 3.5 20 6.5l-3 3" />
      <Path d="M4 11.5V10a3.5 3.5 0 0 1 3.5-3.5H20" />
      <Path d="M7 20.5 4 17.5l3-3" />
      <Path d="M20 12.5V14a3.5 3.5 0 0 1-3.5 3.5H4" />
    </>
  ),
  note: () => (
    <>
      <Rect x="5" y="3.5" width="14" height="17" rx="2.5" />
      <Path d="M8.5 8h7M8.5 12h7M8.5 16h4" />
    </>
  ),
  map: () => (
    <>
      <Path d="M9 4 3.5 6v14L9 18l6 2 5.5-2V4L15 6z" />
      <Path d="M9 4v14M15 6v14" />
    </>
  ),
  globe: () => (
    <>
      <Circle cx="12" cy="12" r="8.5" />
      <Path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5S9.4 5.9 12 3.5z" />
    </>
  ),
  external: () => (
    <>
      <Path d="M14 4h6v6" />
      <Path d="M20 4 11 13" />
      <Path d="M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4" />
    </>
  ),
  stop: () => <Rect x="7" y="7" width="10" height="10" rx="2" />,
  alert: () => (
    <>
      <Circle cx="12" cy="12" r="8.5" />
      <Path d="M12 7.5v5.5M12 16.2v.3" />
    </>
  ),
  smartphone: () => (
    <>
      <Rect x="6.5" y="2.5" width="11" height="19" rx="3" />
      <Path d="M10.5 18.5h3" />
    </>
  ),
  image: () => (
    <>
      <Rect x="3" y="4" width="18" height="16" rx="3" />
      <Circle cx="9" cy="10" r="1.8" />
      <Path d="M21 16l-5-5-8 9" />
    </>
  ),
  camera: cameraShape,
  cameraOff: () => (
    <>
      {cameraShape()}
      <Path d="M3 3l18 18" />
    </>
  ),
  refresh: () => (
    <>
      <Path d="M20 11a8 8 0 1 0-2.3 5.7" />
      <Path d="M20 4v7h-7" />
    </>
  ),
  close: () => <Path d="M7 7l10 10M17 7L7 17" />,
  play: () => <Path d="M8 5.5v13l10.5-6.5z" />,
  volume: () => (
    <>
      <Path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z" />
      <Path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
    </>
  ),
  reply: () => (
    <>
      <Path d="M10 7 5 12l5 5" />
      <Path d="M5 12h9a5 5 0 0 1 5 5v1" />
    </>
  ),
  spark: () => <Path d="M12 4v4M12 16v4M4 12h4M16 12h4M6.5 6.5l2.5 2.5M15 15l2.5 2.5M6.5 17.5 9 15M15 9l2.5-2.5" />,
  "check-circle": () => (
    <>
      <Circle cx="12" cy="12" r="9" />
      <Path d="M8 12.5l2.8 2.8L16.5 9.5" />
    </>
  ),
  edit: () => (
    <>
      <Path d="M4 20h4L19 9l-4-4L4 16z" />
      <Path d="M13.5 6.5l4 4" />
    </>
  ),
};
