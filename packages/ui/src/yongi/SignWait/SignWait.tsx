import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "../../Text";
import type { Species } from "@yongi/shared";
import { PulseDots } from "../../base/PulseDots";
import { YongiAvatar } from "../YongiAvatar";
import { styles } from "./SignWait.styles";

export type SignWaitProps = {
  species: Species;
  title: string;
  desc?: string;
  children?: ReactNode;
  /** 세로 사이. 기본 24 (Login). 서명 화면들은 22 */
  gap?: number;
  /** 기다림 점의 읽기 글 (DR-35). 없으면 기본 글. */
  label?: string;
};

// verify-allow: UI1 DR-35 기다림 점 기본 읽기 글 (label prop을 안 준 쓰는 쪽을 위해)
const DEFAULT_LABEL = "기다리는 중";

/** 파우치 창(로그인, 서명)이 떠 있는 동안: 꽃색 연한 원 안 용이(88), 제목, 설명, (요약 카드), 기다림 점 셋. 점은 맨 아래. */
export function SignWait({ species, title, desc, children, gap, label }: SignWaitProps) {
  return (
    <View style={[styles.column, gap !== undefined ? { gap } : null]}>
      <YongiAvatar species={species} size={88} backdrop="tint" />
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {desc ? <Text style={styles.desc}>{desc}</Text> : null}
      {children}
      <View testID="sign-wait-dots" accessible accessibilityRole="progressbar" accessibilityLabel={label ?? DEFAULT_LABEL}>
        <PulseDots size={8} count={3} tone="accent" />
      </View>
    </View>
  );
}
