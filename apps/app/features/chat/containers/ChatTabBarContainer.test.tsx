import { act, fireEvent, screen } from "@testing-library/react-native";
import { Keyboard } from "react-native";
import { createTestApp, renderWithApp } from "../../../testing/render";
import { ChatTabBarContainer } from "./ChatTabBarContainer";

/** 키보드 사건은 jest에서 일으킬 수 없어 듣는 쪽을 모은다. */
function captureKeyboard(): (name: string) => void {
  const handlers: Record<string, (() => void)[]> = {};
  jest.spyOn(Keyboard, "addListener").mockImplementation((name, listener) => {
    (handlers[name] ??= []).push(listener as () => void);
    return { remove: () => undefined } as ReturnType<typeof Keyboard.addListener>;
  });
  return (name) => handlers[name]?.forEach((handler) => handler());
}

describe("ChatTabBarContainer", () => {
  it("메뉴바 네 칸(시안 글)이 보이고, 키보드가 올라오면 숨는다", async () => {
    const emit = captureKeyboard();
    await renderWithApp(<ChatTabBarContainer />, createTestApp());
    for (const label of ["대화", "심부름 내역", "내 권한", "나"]) expect(screen.getByRole("tab", { name: label })).toBeTruthy();
    expect(screen.getByRole("tab", { name: "대화" })).toBeSelected();
    await act(async () => {
      emit("keyboardWillShow");
      emit("keyboardDidShow");
    });
    expect(screen.queryByRole("tab", { name: "대화" })).toBeNull();
    await act(async () => {
      emit("keyboardWillHide");
      emit("keyboardDidHide");
    });
    expect(screen.getByRole("tab", { name: "대화" })).toBeTruthy();
  });

  it("지금 탭을 알리고, 화면이 있는 탭만 눌러서 간다 (나는 화면이 생길 때까지 아무 일 없다)", async () => {
    const onSelect = jest.fn();
    await renderWithApp(<ChatTabBarContainer active="errands" onSelect={onSelect} />, createTestApp());
    expect(screen.getByRole("tab", { name: "심부름 내역" })).toBeSelected();
    await fireEvent.press(screen.getByRole("tab", { name: "대화" }));
    expect(onSelect).toHaveBeenLastCalledWith("chat");
    onSelect.mockClear();
    await fireEvent.press(screen.getByRole("tab", { name: "내 권한" }));
    expect(onSelect).toHaveBeenLastCalledWith("perms");
    onSelect.mockClear();
    await fireEvent.press(screen.getByRole("tab", { name: "나" }));
    expect(onSelect).not.toHaveBeenCalled();
  });
});
