import { isOffline } from "./use-online";

describe("끊김 판단 (netinfo 상태)", () => {
  it("연결이 없거나 인터넷에 닿지 않음이 분명하면 끊김", () => {
    expect(isOffline({ isConnected: false, isInternetReachable: false })).toBe(true);
    expect(isOffline({ isConnected: true, isInternetReachable: false })).toBe(true);
    expect(isOffline({ isConnected: false, isInternetReachable: null })).toBe(true);
  });

  it("모름(null)은 온라인으로 본다", () => {
    expect(isOffline({ isConnected: null, isInternetReachable: null })).toBe(false);
    expect(isOffline({ isConnected: true, isInternetReachable: null })).toBe(false);
    expect(isOffline({ isConnected: true, isInternetReachable: true })).toBe(false);
  });
});
