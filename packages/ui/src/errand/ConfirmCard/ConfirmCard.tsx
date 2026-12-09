import type { ReactNode } from "react";
import { View } from "react-native";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { Panel } from "../../base/Panel";
import { PillButton } from "../../base/PillButton";
import { TextButton } from "../../base/TextButton";
import { EXPIRED_OPACITY, RESULT_ICON_SIZE, RESULT_ICON_STROKE, styles } from "./ConfirmCard.styles";

export type ConfirmCardButton = { label: string; onPress: () => void; busy?: boolean; disabled?: boolean; accessibilityLabel?: string };

export type ConfirmCardProps = {
  say: string;
  children?: ReactNode;
  /** 용이 말과 흰 판 사이 (SellDraft, DealBuyer의 사진 줄). 껍데기 안 사이 10을 그대로 쓴다. */
  media?: ReactNode;
  note?: ReactNode;
  life?: "live" | "used" | "expired";
  usedLabel?: string;
  expiredLabel?: string;
  signCancelNote?: string;
  primary?: ConfirmCardButton;
  secondary?: ConfirmCardButton;
  order?: "primary-first" | "secondary-first";
  primaryKind?: "primary" | "secondary";
  /** 버튼 아래 가운데 한 줄 이유 (DR-89: 꺼진 "올려 줘"의 이유). 살아 있을 때만 */
  buttonNote?: string;
  /** 버튼 아래 글자 버튼 (DR-70 주문 카드의 "옵션 바꾸기"). 살아 있을 때만. 자리와 크기는 시안이 없어 카드 안 작은 글자 버튼(compact)을 가운데에 둔다 (확인 필요: 디자인 세션) */
  textButton?: { label: string; onPress: () => void; disabled?: boolean };
};

/**
 * 대화 안 카드: 회색 껍데기 안 용이 말, 흰 판(줄들), 판 밖 메모, 버튼 둘.
 * 종류(결제, 전화, 막힘, 결과)를 모른다. 모양 차이는 children, note, order로만.
 * 씀은 버튼 자리에 체크와 누른 버튼 글, 지남은 투명도 0.5와 시계와 지난 글.
 */
export function ConfirmCard({
  say,
  children,
  media,
  note,
  life = "live",
  usedLabel,
  expiredLabel,
  signCancelNote,
  primary,
  secondary,
  order = "primary-first",
  primaryKind = "primary",
  buttonNote,
  textButton,
}: ConfirmCardProps) {
  const primaryButton = primary ? (
    <View key="primary" style={styles.slot}>
      <PillButton
        label={primary.label}
        kind={primaryKind === "primary" ? "primary" : "plain"}
        size="md"
        onPress={primary.onPress}
        busy={primary.busy}
        disabled={primary.disabled}
        {...(primary.accessibilityLabel !== undefined ? { accessibilityLabel: primary.accessibilityLabel } : {})}
      />
    </View>
  ) : null;
  const secondaryButton = secondary ? (
    <View key="secondary" style={styles.slot}>
      <PillButton
        label={secondary.label}
        kind="plain"
        size="md"
        onPress={secondary.onPress}
        busy={secondary.busy}
        disabled={secondary.disabled}
      />
    </View>
  ) : null;
  const buttons = order === "secondary-first" ? [secondaryButton, primaryButton] : [primaryButton, secondaryButton];
  const wide = life !== "live" || !(primary && secondary);
  const resultLabel = life === "used" ? usedLabel : life === "expired" ? expiredLabel : undefined;

  return (
    <View
      testID="confirm-card"
      accessibilityRole="group"
      style={[styles.shell, wide ? styles.wide : null, life === "expired" ? { opacity: EXPIRED_OPACITY } : null]}
    >
      <Text style={styles.say}>{say}</Text>
      {media}
      {children ? (
        <Panel tone="white">
          <View style={styles.lines}>{children}</View>
        </Panel>
      ) : null}
      {note}
      {life === "live" ? (
        <>
          {primary || secondary ? <View style={styles.buttons}>{buttons}</View> : null}
          {textButton ? (
            <View testID="confirm-card-text-button" style={styles.textButton}>
              <TextButton label={textButton.label} size="compact" tone="muted" onPress={textButton.onPress} disabled={textButton.disabled} />
            </View>
          ) : null}
          {buttonNote ? <Text testID="confirm-card-button-note" style={styles.buttonNote}>{buttonNote}</Text> : null}
          {signCancelNote ? <Text style={styles.signCancel}>{signCancelNote}</Text> : null}
        </>
      ) : resultLabel ? (
        <View testID="confirm-card-result" accessible accessibilityLabel={resultLabel} style={styles.result}>
          <Icon
            name={life === "used" ? "check" : "clock"}
            size={RESULT_ICON_SIZE}
            color="muted"
            strokeWidth={RESULT_ICON_STROKE}
          />
          <Text style={styles.resultLabel}>{resultLabel}</Text>
        </View>
      ) : null}
    </View>
  );
}
