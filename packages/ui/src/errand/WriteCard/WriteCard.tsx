import { View } from "react-native";
import type { IconName } from "@yongi/shared";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { KvRow } from "../../base/KvRow";
import { PillButton } from "../../base/PillButton";
import {
  ERROR_ICON_STROKE,
  EXPIRED_OPACITY,
  HEADER_ICON,
  HEADER_ICON_STROKE,
  RESULT_ICON,
  RESULT_ICON_STROKE,
  styles,
} from "./WriteCard.styles";

export type WriteCardButton = { label: string; onPress: () => void; busy?: boolean; disabled?: boolean };

export type WriteCardProps = {
  service: { icon: IconName; label: string };
  say: string;
  fields: { label: string; value: string }[];
  body?: string;
  foot: string;
  life?: "live" | "used" | "expired";
  /** 보냈어요 · 오후 5:21 (버튼 자리에 체크와 이 글) */
  usedLabel?: string;
  /** 못 보냈어요. Gmail이 받지 않았어요. (버튼 위 빨강 한 줄) */
  error?: string;
  primary?: WriteCardButton;
  secondary?: WriteCardButton;
};

/**
 * 돈 없는 쓰기 확인 카드 (메일 보내기, 일정 만들기). 돈 확인 카드(ConfirmCard)와 일부러 다르게 그린다:
 * 흰 바탕 + 1px 테두리 + 그림자, 맨 위 서비스 머리, 금액 줄과 방패 줄이 없다 (DR-77).
 * 버튼은 눌렸는지만 알린다. 쓰기 실행과 토큰 검사는 컨테이너와 서버가 한다.
 */
export function WriteCard({ service, say, fields, body, foot, life = "live", usedLabel, error, primary, secondary }: WriteCardProps) {
  const showButtons = life === "live" && (primary || secondary);
  return (
    <View testID="write-card" accessibilityRole="group" style={[styles.shell, life === "expired" ? { opacity: EXPIRED_OPACITY } : null]}>
      <View testID="write-card-head" accessible accessibilityLabel={service.label} style={styles.head}>
        <Icon name={service.icon} size={HEADER_ICON} color="muted" strokeWidth={HEADER_ICON_STROKE} />
        <Text style={styles.headLabel}>{service.label}</Text>
      </View>
      <Text style={styles.say}>{say}</Text>
      {fields.length > 0 ? (
        <View style={styles.fields}>
          {fields.map((field) => (
            <KvRow key={field.label} label={field.label} value={field.value} />
          ))}
        </View>
      ) : null}
      {body ? (
        <View testID="write-card-body" style={styles.body}>
          <Text style={styles.bodyText}>{body}</Text>
        </View>
      ) : null}
      <Text style={styles.foot}>{foot}</Text>
      {life === "used" && usedLabel ? (
        <View testID="write-card-result" accessible accessibilityLabel={usedLabel} style={styles.result}>
          <Icon name="check" size={RESULT_ICON} color="muted" strokeWidth={RESULT_ICON_STROKE} />
          <Text style={styles.resultLabel}>{usedLabel}</Text>
        </View>
      ) : null}
      {life === "live" && error ? (
        <View testID="write-card-error" accessible accessibilityLabel={error} style={styles.result}>
          <Icon name="alert" size={RESULT_ICON} color="danger" strokeWidth={ERROR_ICON_STROKE} />
          <Text style={styles.errorLabel}>{error}</Text>
        </View>
      ) : null}
      {showButtons ? (
        <View style={styles.buttons}>
          {primary ? (
            <View style={styles.slot}>
              <PillButton label={primary.label} kind="primary" size="md" onPress={primary.onPress} busy={primary.busy} disabled={primary.disabled} />
            </View>
          ) : null}
          {secondary ? (
            <View style={styles.slot}>
              <PillButton
                label={secondary.label}
                kind="secondary"
                size="md"
                onPress={secondary.onPress}
                busy={secondary.busy}
                disabled={secondary.disabled}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
