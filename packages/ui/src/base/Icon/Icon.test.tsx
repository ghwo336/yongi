import { render, screen } from "@testing-library/react-native";
import { HIDDEN } from "../../testing";
import { ICON_PATHS } from "./Icon.paths";
import { Icon } from "./Icon";

describe("Icon", () => {
  test("이름마다 그림이 있다", () => {
    expect(Object.keys(ICON_PATHS)).toHaveLength(64);
  });

  test("접근성에서 숨긴다 (장식)", async () => {
    await render(<Icon name="check" />);
    const node = screen.getByTestId("icon-check", HIDDEN);
    expect(node.props.accessible).toBe(false);
  });

  test.each(["image", "camera", "cameraOff", "refresh", "close"] as const)("사진 보내기 아이콘 %s (DR-86)", async (name) => {
    await render(<Icon name={name} size={22} />);
    expect(screen.getByTestId(`icon-${name}`, HIDDEN)).toBeTruthy();
    expect(ICON_PATHS[name]).toBeDefined();
  });

  test("spark (생각하는 중, DR-90)", async () => {
    await render(<Icon name="spark" size={14} color="muted" />);
    expect(screen.getByTestId("icon-spark", HIDDEN)).toBeTruthy();
    expect(ICON_PATHS.spark).toBeDefined();
  });

  test.each(["play", "volume"] as const)("용이 소개 영상 아이콘 %s (DR-113)", async (name) => {
    await render(<Icon name={name} size={20} color="bg" />);
    expect(screen.getByTestId(`icon-${name}`, HIDDEN)).toBeTruthy();
    expect(ICON_PATHS[name]).toBeDefined();
  });

  test.each(["check-circle", "edit"] as const)("2026-12-09d 아이콘 %s (DR-71, DR-74)", async (name) => {
    await render(<Icon name={name} size={24} />);
    expect(screen.getByTestId(`icon-${name}`, HIDDEN)).toBeTruthy();
    expect(ICON_PATHS[name]).toBeDefined();
  });
});
