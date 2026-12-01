import { identity, IdentityUnavailableError } from "./identity";

describe("본인 인증 창", () => {
  it("1a에는 기본 구현이 없다 (Q-11)", async () => {
    await expect(identity.open("https://x.example")).rejects.toBeInstanceOf(IdentityUnavailableError);
  });
});
