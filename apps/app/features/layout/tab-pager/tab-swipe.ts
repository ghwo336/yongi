/**
 * 탭 사이 밀기 판단 (DR-87, motion.md "탭 사이 밀기"). 값과 판단만 있는 순수 함수라 시험이 쉽고,
 * 'worklet'이라 제스처 콜백(UI 스레드)에서 그대로 부른다. 화면 요소는 여기 없다.
 */

/** 시작 판정: 가로로 이만큼 넘고, 가로가 세로의 두 배를 넘을 때 */
export const ACTIVATE_DISTANCE = 12;
export const HORIZONTAL_RATIO = 2;
/** 놓았을 때: 화면 폭의 이 비율을 넘었거나, 초당 이 빠르기 이상(같은 방향)이면 넘어간다 */
export const COMMIT_FRACTION = 0.35;
export const COMMIT_VELOCITY = 500;
/** 넘어감 250ms, 제자리 200ms (ease-out cubic, 튕김 없음) */
export const COMMIT_MS = 250;
export const RETURN_MS = 200;
/** 끝 탭에서 더 밀기: 손가락의 1/3, 최대 40 */
export const EDGE_RESISTANCE = 1 / 3;
export const EDGE_MAX = 40;
/** 화면 양 가장자리 20은 OS 뒤로 쓸기 몫이라 밀기가 시작되지 않는다 */
export const SCREEN_EDGE = 20;

/** 밀기가 꺼지는 때 (DECISIONS.md 1번). 글을 고르는 중은 읽을 API가 없어 키보드 열림과 입력칸 초점이 갈음한다. */
export type TabSwipeFlags = {
  keyboardOpen: boolean;
  inputFocused: boolean;
  /** 시트나 모달, 탭 위에 쌓인 화면이 떠 있음 */
  overlayOpen: boolean;
  /** 목록이 관성으로 세로 스크롤 중 */
  momentum: boolean;
  screenReader: boolean;
  /** 지금 넘어가거나 돌아오는 중 */
  settling: boolean;
};

export function isTabSwipeDisabled(flags: TabSwipeFlags): boolean {
  "worklet";
  return flags.keyboardOpen || flags.inputFocused || flags.overlayOpen || flags.momentum || flags.screenReader || flags.settling;
}

/** 손가락을 댄 자리가 가장자리 20 안이면 시작하지 않는다 */
export function startsInScreenEdge(x: number, width: number): boolean {
  "worklet";
  return x < SCREEN_EDGE || x > width - SCREEN_EDGE;
}

export type ActivationDecision = "wait" | "activate" | "fail";

/**
 * 손가락이 움직일 때마다 묻는다. 가로로 12 넘고 세로의 두 배 넘으면 시작, 세로가 먼저 12를 넘으면 세로 스크롤이라 그 손길은 포기.
 */
export function decideActivation(dx: number, dy: number): ActivationDecision {
  "worklet";
  const ax = Math.abs(dx);
  const ay = Math.abs(dy);
  if (ax > ACTIVATE_DISTANCE && ax > HORIZONTAL_RATIO * ay) return "activate";
  if (ay > ACTIVATE_DISTANCE) return "fail";
  return "wait";
}

/**
 * 끌고 있는 위치(소수 탭 번호). 손가락 왼쪽(dx < 0)이면 다음 탭 쪽으로 간다.
 * 첫 탭에서 오른쪽, 끝 탭에서 왼쪽은 손가락의 1/3만, 최대 40까지 (`reduceMotion`이면 따라오지 않는다).
 */
export function dragPosition(index: number, dx: number, width: number, count: number, reduceMotion: boolean): number {
  "worklet";
  if (reduceMotion || width <= 0) return index;
  const raw = index - dx / width;
  const last = count - 1;
  if (raw < 0) return -Math.min((-raw * width) * EDGE_RESISTANCE, EDGE_MAX) / width;
  if (raw > last) return last + Math.min(((raw - last) * width) * EDGE_RESISTANCE, EDGE_MAX) / width;
  return raw;
}

/** 놓았을 때 도착할 탭 번호. 옆 탭이 없으면 제자리 (돌아서 반대 끝으로 가지 않는다) */
export function releaseTarget(index: number, dx: number, velocityX: number, width: number, count: number): number {
  "worklet";
  if (width <= 0) return index;
  const direction = dx < 0 ? 1 : dx > 0 ? -1 : 0;
  if (direction === 0) return index;
  const far = Math.abs(dx) > COMMIT_FRACTION * width;
  const fast = Math.abs(velocityX) >= COMMIT_VELOCITY && Math.sign(velocityX) === Math.sign(dx);
  if (!far && !fast) return index;
  const next = index + direction;
  return next < 0 || next > count - 1 ? index : next;
}

/** 이 이동에 쓸 시간 (넘어감 250, 제자리 200) */
export function settleDuration(index: number, target: number): number {
  "worklet";
  return target !== index ? COMMIT_MS : RETURN_MS;
}
