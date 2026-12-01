import type { Me } from "../me/hooks/use-me";
import { nextOnboardingRoute } from "./gate";

function me(patch: { verified?: boolean; verifyDeferred?: boolean; species?: "flower"; awake?: boolean; wakeDeferred?: boolean }): Me {
  return {
    user: {
      displayName: "호재",
      ...(patch.species ? { species: patch.species } : {}),
      verifyDeferred: patch.verifyDeferred ?? false,
      wakeDeferred: patch.wakeDeferred ?? false,
    },
    agent: { awake: patch.awake ?? false, wakeSteps: [] },
    identity: { verified: patch.verified ?? false },
  };
}

describe("처음 열 때 어디로 (navigation.md 표)", () => {
  it("인증 없음이고 미루지도 않았으면 Verify", () => {
    expect(nextOnboardingRoute(me({}), false)).toBe("/verify");
  });
  it("인증했거나 미뤘고 종이 없으면 Pick", () => {
    expect(nextOnboardingRoute(me({ verified: true }), false)).toBe("/pick");
    expect(nextOnboardingRoute(me({ verifyDeferred: true }), true)).toBe("/pick");
  });
  it("종이 있고 알림을 안 물었으면 Notify", () => {
    expect(nextOnboardingRoute(me({ verified: true, species: "flower" }), false)).toBe("/notify");
  });
  it("알림을 물었고 용이를 안 깨웠고 미루지도 않았으면 Wake", () => {
    expect(nextOnboardingRoute(me({ verified: true, species: "flower" }), true)).toBe("/wake");
  });
  it("그 밖에는 대화 탭", () => {
    expect(nextOnboardingRoute(me({ verified: true, species: "flower", awake: true }), true)).toBe("/");
    expect(nextOnboardingRoute(me({ verified: true, species: "flower", wakeDeferred: true }), true)).toBe("/");
  });
});
