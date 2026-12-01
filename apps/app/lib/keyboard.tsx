import { KeyboardAvoidingView, Platform } from "react-native";
import type { ReactNode } from "react";

/** 입력칸에 초점이 가면 아래 버튼이 키보드 위로 보이게 올린다 (Pick, PickGate "키보드"). 플랫폼 분기는 lib 안에서만. */
export function KeyboardAvoider({ children }: { children: ReactNode }) {
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      {children}
    </KeyboardAvoidingView>
  );
}
