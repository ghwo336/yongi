import { Pressable, View } from "react-native";
import { Text } from "../../Text";
import Svg, { Path } from "react-native-svg";
import type { Species } from "@yongi/shared";
import { color, species as speciesColors } from "../../tokens";
import { YongiAvatar } from "../../yongi/YongiAvatar";
import { CHECK, styles } from "./SpeciesCard.styles";

export type SpeciesCardProps = {
  species: Species;
  name: string;
  selected?: boolean;
  tag?: { text: string; tone: "accent" | "muted" };
  onPress: () => void;
};

/**
 * 종 카드 (2x2 격자). 카드 전체를 누른다 ("바꾸기"는 버튼이 아니라 표시).
 * 바깥 radiogroup은 쓰는 쪽이 만든다. 강조색은 카드의 종 색이다 (선택한 종이 곧 앱 색이 될 것).
 */
export function SpeciesCard({ species, name, selected, tag, onPress }: SpeciesCardProps) {
  const accent = speciesColors[species].accent;
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={tag ? `${name}, ${tag.text}` : name}
      accessibilityState={{ checked: Boolean(selected) }}
      onPress={onPress}
      style={({ pressed }) => [styles.card, selected ? [styles.cardSelected, { borderColor: accent }] : null, pressed ? { opacity: 0.6 } : null]}
    >
      {selected ? (
        <View testID="species-check" style={[styles.badge, { backgroundColor: accent }]}>
          <Svg width={CHECK} height={CHECK} viewBox="0 0 16 16" fill="none" stroke={color.bg} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M3.5 8.2 6.5 11l6-6.5" />
          </Svg>
        </View>
      ) : null}
      <YongiAvatar species={species} size={76} />
      <Text style={styles.name}>{name}</Text>
      {tag ? (
        <Text style={[styles.tag, tag.tone === "accent" ? [styles.tagAccent, { color: accent }] : styles.tagMuted]}>{tag.text}</Text>
      ) : null}
    </Pressable>
  );
}
