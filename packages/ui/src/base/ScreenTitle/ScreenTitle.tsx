import { View } from "react-native";
import { Text } from "../../Text";
import { DESC_LINE_HEIGHT, styles } from "./ScreenTitle.styles";

export type ScreenTitleProps = {
  title: string;
  description?: string;
  /** 글자 크기 단계. 기본 title1 (26/34). 보드마다 다르다: 본인 인증 소개와 입력 title2, 대기와 실패 title3 */
  size?: "title1" | "title2" | "title3";
  /** 가운데 맞춤 (대기, 실패, Notify, Wake) */
  center?: boolean;
  /** 설명 줄 높이 (보드 기본 23, Pick 22) */
  descriptionLineHeight?: number;
  /** 제목과 설명 사이 (기본 10, Wake 보드는 8) */
  gap?: number;
};

/** 화면 맨 위 제목(header)과 설명. 제목과 설명 사이 기본 10. 한마디 칩 같은 위 요소는 쓰는 쪽이 같은 간격으로 얹는다. */
export function ScreenTitle({ title, description, size = "title1", center, descriptionLineHeight = DESC_LINE_HEIGHT, gap = 10 }: ScreenTitleProps) {
  return (
    <View style={[styles.column, { gap }, center ? styles.center : null]}>
      <Text accessibilityRole="header" style={[styles.title, styles[size], center ? styles.textCenter : null]}>
        {title}
      </Text>
      {description ? <Text style={[styles.desc, { lineHeight: descriptionLineHeight }, center ? styles.textCenter : null]}>{description}</Text> : null}
    </View>
  );
}
