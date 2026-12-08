import { Fragment, useState } from "react";
import { Pressable, View } from "react-native";
import type { IconName } from "@yongi/shared";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { MARK_HIT_SLOP, MARK_ICON_SIZE, PRESSED_OPACITY, styles } from "./ChatMark.styles";

export type ChatMarkProps = {
  /** book (노트), globe (웹) */
  icon: IconName;
  /** "노트에 적었어요: " */
  lead?: string;
  /** 굵은 ink 글, 둘까지. onPress가 없으면 회색 글 (링크 없어짐) */
  links: { label: string; onPress?: () => void }[];
  /** " 외 1곳에서 찾았어요 · 오후 5:20" */
  tail?: string;
  /** 용이 쪽 start, 내 말 쪽 end */
  align: "start" | "end";
  /** 줄 전체 (출처 시트) */
  onPress?: () => void;
};

/** 말풍선이나 카드 바로 아래 붙는 작은 줄: 아이콘 14, 회색 글 12, 굵은 링크 글. 링크가 둘이면 쉼표로 이어 읽는다. */
export function ChatMark({ icon, lead, links, tail, align, onPress }: ChatMarkProps) {
  /** 링크가 둘이면 누른 쪽만 0.6 (DR-79) */
  const [pressedLink, setPressedLink] = useState<number | null>(null);
  const body = (
    <View testID="chat-mark" style={[styles.row, align === "end" ? styles.end : styles.start]}>
      <Icon name={icon} size={MARK_ICON_SIZE} color="muted" />
      <Text style={styles.text}>
        {lead}
        {links.map((link, index) => (
          <Fragment key={`${link.label}-${index}`}>
            {index > 0 ? ", " : null}
            <Text
              accessibilityRole={link.onPress && !onPress ? "link" : undefined}
              onPress={link.onPress && !onPress ? link.onPress : undefined}
              onPressIn={link.onPress && !onPress ? () => setPressedLink(index) : undefined}
              onPressOut={link.onPress && !onPress ? () => setPressedLink(null) : undefined}
              style={[link.onPress || onPress ? styles.link : styles.linkGone, pressedLink === index ? { opacity: PRESSED_OPACITY } : null]}
            >
              {link.label}
            </Text>
          </Fragment>
        ))}
        {tail}
      </Text>
    </View>
  );
  if (!onPress) return body;
  const label = `${lead ?? ""}${links.map((l) => l.label).join(", ")}${tail ?? ""}`;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={label}
      hitSlop={MARK_HIT_SLOP}
      onPress={onPress}
      style={({ pressed }) => [align === "end" ? styles.end : styles.start, pressed ? { opacity: PRESSED_OPACITY } : null]}
    >
      {body}
    </Pressable>
  );
}
