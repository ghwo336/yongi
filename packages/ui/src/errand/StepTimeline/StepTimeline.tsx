import { View } from "react-native";
import { Text } from "../../Text";
import { useYongiTheme } from "../../base/theme";
import { styles } from "./StepTimeline.styles";

export type TimelineStep = { label: string; at?: string; state: "done" | "now" | "todo"; /** 이 줄의 상태 읽기 글 (DR-37). 있으면 stateLabels보다 앞선다. */ statusLabel?: string };
export type StepTimelineStateLabels = { done: string; now: string; todo: string };
export type StepTimelineProps = {
  steps: TimelineStep[];
  /** 읽기 글에 붙는 상태 낱말 (끝남, 지금, 아직). 글은 props로 받는다. 없으면 상태는 읽히지 않는다. */
  stateLabels?: StepTimelineStateLabels;
};

const LABEL = { done: styles.labelDone, now: styles.labelNow, todo: styles.labelTodo } as const;

/** 세로 단계. 끝남(채운 점), 지금(꽃색 점, 600), 아직(빈 점). 시간은 이름 아래. 목록이고 줄마다 "이름, 상태, 시간"으로 읽힌다. */
export function StepTimeline({ steps, stateLabels }: StepTimelineProps) {
  const theme = useYongiTheme();
  return (
    <View testID="step-timeline" accessibilityRole="list" style={styles.list}>
      {steps.map((step, index) => {
        const last = index === steps.length - 1;
        const spoken = [step.label, step.statusLabel ?? stateLabels?.[step.state], step.at].filter((part): part is string => part !== undefined && part !== "").join(", ");
        return (
          <View
            key={`${index}-${step.label}`}
            testID="step-timeline-item"
            accessible
            accessibilityLabel={spoken}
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
