import { Pressable } from "react-native";
import { SwitchTrack } from "./SwitchTrack";

export type SwitchProps = {
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  busy?: boolean;
  label: string;
};

/** 켬/끔 스위치. 진행 중(서명 대기)에는 값을 바꾸지 않는다. 체인 판정 뒤 쓰는 쪽이 value를 바꾼다. */
export function Switch({ value, onChange, disabled, busy, label }: SwitchProps) {
  const inactive = Boolean(disabled || busy);
  return (
    <Pressable
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked: value, disabled: inactive, busy: Boolean(busy) }}
      disabled={inactive}
      hitSlop={{ top: 6, bottom: 6 }}
      onPress={() => onChange(!value)}
    >
      <SwitchTrack value={value} disabled={disabled} busy={busy} />
    </Pressable>
  );
}
