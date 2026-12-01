import { View } from "react-native";
import { Text } from "../../Text";
import { useYongiTheme } from "../../base/theme";
import { styles } from "./StepTimeline.styles";

export type TimelineStep = { label: string; at?: string; state: "done" | "now" | "todo" };
export type StepTimelineProps = { steps: TimelineStep[] };

const LABEL = { done: styles.labelDone, now: styles.labelNow, todo: styles.labelTodo } as const;

/** 세로 단계. 끝남(채운 점), 지금(꽃색 점, 600), 아직(빈 점). 시간은 이름 아래. 목록이고 줄마다 "이름, 시간"으로 읽힌다. */
export function StepTimeline({ steps }: StepTimelineProps) {
  const theme = useYongiTheme();
  return (
    <View testID="step-timeline" accessibilityRole="list" style={styles.list}>
      {steps.map((step, index) => {
        const last = index === steps.length - 1;
        return (
          <View
            key={`${index}-${step.label}`}
            testID="step-timeline-item"
            accessible
            accessibilityLabel={step.at ? `${step.label}, ${step.at}` : step.label}
            style={styles.item}
          >
            <View style={styles.rail} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <View
                testID={`step-dot-${step.state}`}
                style={[
                  styles.dot,
                  step.state === "done" ? styles.dotDone : step.state === "now" ? { backgroundColor: theme.accent } : styles.dotTodo,
                ]}
              />
              {last ? null : <View style={[styles.line, step.state === "done" ? styles.lineDone : styles.lineLater]} />}
            </View>
            <View style={styles.texts}>
              <Text style={[styles.label, LABEL[step.state]]}>{step.label}</Text>
              {step.at ? <Text style={styles.at}>{step.at}</Text> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}
