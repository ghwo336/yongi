import { Keyboard, KeyboardAvoidingView, Platform } from "react-native";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";

/** 입력칸에 초점이 가면 아래 버튼이 키보드 위로 보이게 올린다 (Pick, PickGate "키보드"). 플랫폼 분기는 lib 안에서만. */
export function KeyboardAvoider({ children }: { children: ReactNode }) {
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {children}
    </KeyboardAvoidingView>
  );
}

/**
 * 키보드가 올라와 있는지. iOS는 올라오기 시작할 때(Will), 안드로이드는 다 올라온 뒤(Did) 알려 준다.
 * 대화 탭이 입력창을 키보드에 붙일 때 쓴다 (ChatKeyboard 보드, DR-34). 플랫폼 분기는 lib 안에서만.
 */
export function useKeyboardOpen(): boolean {
  const [open, setOpen] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", () => setOpen(true));
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return open;
}
