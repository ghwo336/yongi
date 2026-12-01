import { View } from "react-native";
import { Text } from "../../Text";
import { YongiAvatar } from "../../yongi/YongiAvatar";
import { styles } from "./OnboardingHero.styles";

export type OnboardingHeroProps = {
  title: [string, string];
  desc: [string, string];
};

/** 시작 화면: 용이 셋 가로(숲 64, 꽃 120 가운데, 물 64), 두 줄 제목, 두 줄 설명. 제목이 header. */
export function OnboardingHero({ title, desc }: OnboardingHeroProps) {
  return (
    <View style={styles.hero}>
      <View style={styles.yongis}>
        <YongiAvatar species="forest" size={64} />
        <View style={styles.center}>
          <YongiAvatar species="flower" size={120} />
        </View>
        <YongiAvatar species="water" size={64} />
      </View>
      <View style={styles.texts}>
        <Text accessibilityRole="header" style={styles.title}>
          {title.join("\n")}
        </Text>
        <Text style={styles.desc}>{desc.join("\n")}</Text>
      </View>
    </View>
  );
}
