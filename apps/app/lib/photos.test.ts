import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { photos } from "./photos";

jest.mock("expo-image-picker", () => ({
  launchImageLibraryAsync: jest.fn(),
  launchCameraAsync: jest.fn(),
  getCameraPermissionsAsync: jest.fn(),
  requestCameraPermissionsAsync: jest.fn(),
}));
jest.mock("expo-image-manipulator", () => ({
  manipulateAsync: jest.fn(async (uri: string) => ({ uri: "file:///out-" + uri.split("/").pop(), width: 1, height: 1 })),
  SaveFormat: { JPEG: "jpeg" },
}));

const picker = ImagePicker as unknown as Record<"launchImageLibraryAsync" | "launchCameraAsync" | "getCameraPermissionsAsync" | "requestCameraPermissionsAsync", jest.Mock>;
const manipulate = ImageManipulator.manipulateAsync as unknown as jest.Mock;
const MB = 1024 * 1024;

beforeEach(() => jest.clearAllMocks());

describe("photos (앨범과 카메라, JPEG 0.85, 긴 변 2048)", () => {
  it("앨범: 여러 장 모두 JPEG 품질 0.85로 다시 저장하고, 긴 변이 2048을 넘는 것만 큰 변을 2048로 줄인다", async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [
        { uri: "file:///wide.heic", width: 4000, height: 3000, fileSize: 5 * MB },
        { uri: "file:///tall.png", width: 1000, height: 3000, fileSize: 3 * MB },
        { uri: "file:///small.jpg", width: 800, height: 600, fileSize: 1 * MB },
      ],
    });
    const result = await photos.pick(4);
    expect(result).toHaveLength(3);
    expect(result.tooLarge).toBe(0);
    expect(result.every((p) => p.type === "image/jpeg" && p.name.endsWith(".jpg"))).toBe(true);
    expect(manipulate.mock.calls.map((c) => c[1])).toEqual([[{ resize: { width: 2048 } }], [{ resize: { height: 2048 } }], []]);
    for (const call of manipulate.mock.calls) expect(call[2]).toEqual({ compress: 0.85, format: "jpeg" });
    // 앨범은 OS 고르기만: 권한을 묻지 않는다
    expect(picker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
    expect(picker.launchImageLibraryAsync).toHaveBeenCalledWith(expect.objectContaining({ allowsMultipleSelection: true, selectionLimit: 4 }));
  });

  it("원본이 20MB를 넘는 것은 넣지 않고 tooLarge로 센다 (정확히 20MB는 들어간다)", async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({
      canceled: false,
      assets: [
        { uri: "file:///big.jpg", width: 9000, height: 6000, fileSize: 20 * MB + 1 },
        { uri: "file:///edge.jpg", width: 3000, height: 2000, fileSize: 20 * MB },
        { uri: "file:///huge.heic", width: 9000, height: 9000, fileSize: 40 * MB },
      ],
    });
    const result = await photos.pick(4);
    expect(result).toHaveLength(1);
    expect(result.tooLarge).toBe(2);
    expect(manipulate).toHaveBeenCalledTimes(1);
  });

  it("고른 장수 상한을 넘으면 앞에서 자른다, 취소와 0장 한도는 빈 목록이고 고르기를 띄우지 않는다", async () => {
    picker.launchImageLibraryAsync.mockResolvedValue({ canceled: false, assets: [1, 2, 3].map((i) => ({ uri: "file:///" + i + ".jpg", width: 10, height: 10 })) });
    expect(await photos.pick(2)).toHaveLength(2);
    picker.launchImageLibraryAsync.mockClear();
    expect(await photos.pick(0)).toHaveLength(0);
    expect(picker.launchImageLibraryAsync).not.toHaveBeenCalled();
    picker.launchImageLibraryAsync.mockResolvedValue({ canceled: true, assets: null });
    expect(await photos.pick(4)).toHaveLength(0);
  });

  it("카메라: 권한이 있으면 바로 찍고 같은 JPEG 0.85, 긴 변 2048로 저장한다", async () => {
    picker.getCameraPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });
    picker.launchCameraAsync.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///cam.jpg", width: 4032, height: 3024, fileSize: 4 * MB }] });
    const result = await photos.capture();
    expect(result).toMatchObject({ status: "ok", photo: { type: "image/jpeg", uri: "file:///out-cam.jpg" } });
    expect(manipulate).toHaveBeenCalledWith("file:///cam.jpg", [{ resize: { width: 2048 } }], { compress: 0.85, format: "jpeg" });
    expect(picker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
  });

  it("카메라: 처음이면 OS 권한 창을 묻고, 허락하면 찍는다. 거절하면 denied (찍기를 띄우지 않는다)", async () => {
    picker.getCameraPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });
    picker.launchCameraAsync.mockResolvedValue({ canceled: false, assets: [{ uri: "file:///a.jpg", width: 100, height: 100 }] });
    expect((await photos.capture()).status).toBe("ok");

    picker.launchCameraAsync.mockClear();
    picker.requestCameraPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false });
    expect(await photos.capture()).toEqual({ status: "denied" });
    expect(picker.launchCameraAsync).not.toHaveBeenCalled();
  });

  it("카메라: 이미 꺼 둔 상태(다시 물을 수 없음)는 묻지 않고 denied, 찍다 닫으면 canceled", async () => {
    picker.getCameraPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false });
    expect(await photos.capture()).toEqual({ status: "denied" });
    expect(picker.requestCameraPermissionsAsync).not.toHaveBeenCalled();
    picker.getCameraPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });
    picker.launchCameraAsync.mockResolvedValue({ canceled: true, assets: null });
    expect(await photos.capture()).toEqual({ status: "canceled" });
  });
});
