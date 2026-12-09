import { ACTIVATE_DISTANCE, decideActivation, dragPosition, isTabSwipeDisabled, releaseTarget, settleDuration } from "./tab-swipe";
import type { TabSwipeFlags } from "./tab-swipe";

const W = 400;
const none: TabSwipeFlags = { keyboardOpen: false, inputFocused: false, overlayOpen: false, momentum: false, screenReader: false, settling: false };

describe("시작 판정", () => {
  it("가로 12 이하는 기다린다", () => expect(decideActivation(ACTIVATE_DISTANCE, 0)).toBe("wait"));
  it("가로 12 넘고 세로의 두 배를 넘으면 시작한다", () => expect(decideActivation(30, 14)).toBe("activate"));
  it("비스듬한 손길(세로의 두 배 이하)은 시작하지 않고, 세로가 12를 넘으면 포기한다", () => {
    expect(decideActivation(26, 13)).toBe("fail");
    expect(decideActivation(30, 20)).toBe("fail");
  });
  it("세로가 먼저 12를 넘으면 그 손길은 세로 스크롤이다", () => {
    expect(decideActivation(4, 13)).toBe("fail");
    expect(decideActivation(-4, -13)).toBe("fail");
  });
  it("왼쪽으로도 같다", () => expect(decideActivation(-20, 3)).toBe("activate"));
});

describe("가장자리 (DR-99)", () => {
  it("가장자리 20 빼기가 없다: 시작 판정은 손가락을 댄 자리를 묻지 않는다", () => {
    expect(decideActivation(30, 3)).toBe("activate");
  });
  it("첫 탭에서 오른쪽, 끝 탭에서 왼쪽으로 세게 밀어도 제자리다 (뒤로 가지 않는다)", () => {
    expect(releaseTarget(0, 300, 900, W, 5)).toBe(0);
    expect(releaseTarget(4, -300, -900, W, 5)).toBe(4);
  });
});

describe("꺼지는 때", () => {
  it("아무것도 없으면 켜져 있다", () => expect(isTabSwipeDisabled(none)).toBe(false));
  it.each(["keyboardOpen", "inputFocused", "overlayOpen", "momentum", "screenReader", "settling"] as const)("%s이면 꺼진다", (key) => {
    expect(isTabSwipeDisabled({ ...none, [key]: true })).toBe(true);
  });
});

describe("끄는 동안 위치", () => {
  it("손가락과 1:1로 따라온다 (왼쪽 = 다음 탭)", () => {
    expect(dragPosition(1, -100, W, 4, false)).toBeCloseTo(1.25);
    expect(dragPosition(1, 100, W, 4, false)).toBeCloseTo(0.75);
  });
  it("첫 탭에서 오른쪽으로는 손가락의 1/3만, 최대 40까지", () => {
    expect(dragPosition(0, 60, W, 4, false) * W).toBeCloseTo(-20);
    expect(dragPosition(0, 300, W, 4, false) * W).toBeCloseTo(-40);
  });
  it("끝 탭에서 왼쪽으로도 같다", () => {
    expect((dragPosition(3, -60, W, 4, false) - 3) * W).toBeCloseTo(20);
    expect((dragPosition(3, -300, W, 4, false) - 3) * W).toBeCloseTo(40);
  });
  it("동작 줄이기면 따라오지 않는다", () => expect(dragPosition(1, -150, W, 4, true)).toBe(1));
});

describe("놓았을 때", () => {
  it("35% 넘게 밀면 넘어간다", () => {
    expect(releaseTarget(1, -141, 0, W, 4)).toBe(2);
    expect(releaseTarget(1, 141, 0, W, 4)).toBe(0);
  });
  it("35% 이하이고 느리면 제자리", () => expect(releaseTarget(1, -139, 100, W, 4)).toBe(1));
  it("초당 500 이상이고 같은 방향이면 조금만 밀어도 넘어간다", () => {
    expect(releaseTarget(1, -30, -500, W, 4)).toBe(2);
    expect(releaseTarget(1, -30, -499, W, 4)).toBe(1);
  });
  it("빠르기가 반대 방향이면 넘어가지 않는다", () => expect(releaseTarget(1, -30, 900, W, 4)).toBe(1));
  it("끝 탭 밖으로는 넘어가지 않고 돌아서 반대 끝으로도 가지 않는다", () => {
    expect(releaseTarget(0, 300, 900, W, 4)).toBe(0);
    expect(releaseTarget(3, -300, -900, W, 4)).toBe(3);
  });
  it("넘어감 250ms, 제자리 200ms", () => {
    expect(settleDuration(1, 2)).toBe(250);
    expect(settleDuration(1, 1)).toBe(200);
  });
});
