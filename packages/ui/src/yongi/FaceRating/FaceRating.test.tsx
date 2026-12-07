import { render, screen, userEvent } from "@testing-library/react-native";
import { SPECIES_ART } from "../YongiAvatar/YongiAvatar.art";
import { faceArt } from "./FaceRating.art";
import { FaceRating } from "./FaceRating";

const items = [
  { face: 3 as const, label: "좋아" },
  { face: 2 as const, label: "그저 그래" },
  { face: 1 as const, label: "별로" },
];

describe("FaceRating", () => {
  test("radiogroup 안에 radio 셋, 얼굴마다 라벨", async () => {
    await render(<FaceRating species="flower" items={items} onPick={jest.fn()} />);
    expect(screen.getByTestId("face-rating").props.accessibilityRole).toBe("radiogroup");
    expect(screen.getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByRole("radio", { name: "별로" })).toBeTruthy();
  });

  test("누른 얼굴 번호를 콜백으로 준다", async () => {
    const onPick = jest.fn();
    await render(<FaceRating species="flower" items={items} onPick={onPick} />);
    await userEvent.press(screen.getByRole("radio", { name: "그저 그래" }));
    expect(onPick).toHaveBeenCalledWith(2);
  });

  test("하나가 진행 중이면 모두 눌리지 않고 그 하나만 busy", async () => {
    const onPick = jest.fn();
    await render(<FaceRating species="flower" items={items} onPick={onPick} busyFace={3} />);
    await userEvent.press(screen.getByRole("radio", { name: "별로" }));
    await userEvent.press(screen.getByRole("radio", { name: "좋아" }));
    expect(onPick).not.toHaveBeenCalled();
    expect(screen.getByRole("radio", { name: "좋아" })).toBeBusy();
    expect(screen.getByRole("radio", { name: "별로" })).not.toBeBusy();
  });

  test("비활성에서는 콜백을 부르지 않는다", async () => {
    const onPick = jest.fn();
    await render(<FaceRating species="flower" items={items} onPick={onPick} disabled />);
    await userEvent.press(screen.getByRole("radio", { name: "좋아" }));
    expect(onPick).not.toHaveBeenCalled();
    expect(screen.getByRole("radio", { name: "좋아" })).toBeDisabled();
  });
});

describe("faceArt", () => {
  const mouthOf = (face: 1 | 2 | 3) =>
    faceArt("flower", face).find((node, index) => node !== SPECIES_ART.flower[index])?.attrs["d"];

  test("3은 좋아(웃는 입), 1은 별로(처진 입), 2는 그저 그래(일자 입)", () => {
    expect(mouthOf(3)).toBe("M29.6 31.4 H34.4 Q34.2 35 32 35 Q29.8 35 29.6 31.4 Z");
    expect(mouthOf(2)).toBe("M29.8 33 H34.2");
    expect(mouthOf(1)).toBe("M29.6 34.4 Q32 31 34.4 34.4");
  });

  test("모든 종에서 기본 입만 표정 입으로 바뀐다", () => {
    for (const species of ["forest", "water", "flower", "star"] as const) {
      const base = SPECIES_ART[species];
      for (const face of [1, 2, 3] as const) {
        const next = faceArt(species, face);
        expect(next).toHaveLength(base.length);
        expect(next.filter((node, index) => node !== base[index])).toHaveLength(1);
      }
    }
  });

  test("sent: 얼굴 셋 대신 체크와 보낸 글 (MoreStates)", async () => {
    await render(<FaceRating species="flower" items={[{ face: 1, label: "좋아" }]} onPick={() => undefined} sent={{ label: "좋았어요로 보냈어요" }} />);
    expect(screen.getByTestId("face-rating-sent")).toBeTruthy();
    expect(screen.getByText("좋았어요로 보냈어요")).toBeTruthy();
    expect(screen.queryByTestId("face-rating")).toBeNull();
  });
});
