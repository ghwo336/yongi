import { View } from "react-native";
import type { IconName } from "@yongi/shared";
import { Text } from "../../Text";
import { Icon } from "../../base/Icon";
import { KvRow } from "../../base/KvRow";
import { PillButton } from "../../base/PillButton";
import {
  ALERT_ICON,
  ERROR_ICON_STROKE,
  EXPIRED_OPACITY,
  HEADER_ICON,
  HEADER_ICON_STROKE,
  RESULT_ICON,
  RESULT_ICON_STROKE,
  SOURCE_ICON,
  UNKNOWN_ICON,
  styles,
} from "./WriteCard.styles";

export type WriteCardButton = { label: string; onPress: () => void; busy?: boolean; disabled?: boolean };

/** 받는 사람 한 줄. said는 사용자가 이 대화에서 이름이나 주소로 말한 사람인지 (DR-81). ui 안 타입이다. */
export type WriteCardRecipient = { name: string; address: string; said: boolean };

export type WriteCardProps = {
  service: { icon: IconName; label: string };
  say: string;
  fields: { label: string; value: string }[];
  body?: string;
  foot: string;
  life?: "live" | "used" | "expired" | "unknown";
  /** 받는 사람을 줄이지 않고 줄마다 보인다 (이름 + 주소). 있으면 fields에 받는 사람 줄을 넣지 않는다 */
  recipients?: WriteCardRecipient[];
  /** "받는 사람 4명" (recipients 위 회색 줄) */
  recipientsLabel?: string;
  /** "내가 말하지 않은 주소" (said가 거짓인 줄 오른쪽 빨강) */
  unsaidLabel?: string;
  /** "내가 말하지 않은 주소가 있어요. 받는 사람이 맞는지 확인해 주세요." (본문 아래 빨강 줄) */
  warning?: string;
  /** "시간이 지나 보내지 않았어요" (일정이면 "만들지 않았어요"). life="expired"일 때 버튼 자리 */
  expiredLabel?: string;
  /** "보냈는지 확인하지 못했어요. Gmail 보낸편지함에서 확인해 주세요." life="unknown"일 때 버튼 위 한 줄 */
  unknownLabel?: string;
  /** 보냈어요 · 오후 5:21 (버튼 자리에 체크와 이 글) */
  usedLabel?: string;
  /** 못 보냈어요. Gmail이 받지 않았어요. (버튼 위 빨강 한 줄) */
  error?: string;
  /** "사진에서 읽었어요. 날짜와 시간이 맞는지 봐 주세요." 사진에서 읽은 값으로 만든 카드에만. foot 위 한 줄 (DR-86) */
  sourceNote?: string;
  primary?: WriteCardButton;
  secondary?: WriteCardButton;
};

/**
 * 돈 없는 쓰기 확인 카드 (메일 보내기, 일정 만들기). 돈 확인 카드(ConfirmCard)와 일부러 다르게 그린다:
 * 흰 바탕 + 1px 테두리 + 그림자, 맨 위 서비스 머리, 금액 줄과 방패 줄이 없다 (DR-77).
 * 버튼은 눌렸는지만 알린다. 쓰기 실행과 토큰 검사는 컨테이너와 서버가 한다.
 */
export function WriteCard({
  service,
  say,
  fields,
  body,
  foot,
  life = "live",
  recipients,
  recipientsLabel,
  unsaidLabel,
  warning,
  expiredLabel,
  unknownLabel,
  usedLabel,
  error,
  sourceNote,
  primary,
  secondary,
}: WriteCardProps) {
  const showButtons = (life === "live" || life === "unknown") && (primary || secondary);
  /** 누른 버튼 하나만 busy, 다른 버튼은 비활성 (대화 카드 공통) */
  const primaryDisabled = primary?.disabled || secondary?.busy;
  const secondaryDisabled = secondary?.disabled || primary?.busy;
  /** 결과 모름은 버튼 둘 다 흰 바탕 테두리 (WriteUnknown 보드) */
  const primaryKind = life === "unknown" ? "secondary" : "primary";
  return (
    <View testID="write-card" accessibilityRole="group" style={[styles.shell, life === "expired" ? { opacity: EXPIRED_OPACITY } : null]}>
      <View testID="write-card-head" accessible accessibilityLabel={service.label} style={styles.head}>
        <Icon name={service.icon} size={HEADER_ICON} color="muted" strokeWidth={HEADER_ICON_STROKE} />
        <Text style={styles.headLabel}>{service.label}</Text>
      </View>
      <Text style={styles.say}>{say}</Text>
      {recipients && recipients.length > 0 ? (
        <View testID="write-card-recipients" style={styles.recipients}>
          {recipientsLabel ? <Text style={styles.recipientsLabel}>{recipientsLabel}</Text> : null}
          <View style={styles.recipientsBox}>
            {recipients.map((recipient, index) => (
              <View
                key={`${recipient.name}:${recipient.address}`}
                testID="write-card-recipient"
                accessible
                accessibilityLabel={[recipient.name, recipient.address, recipient.said ? null : unsaidLabel].filter(Boolean).join(", ")}
                style={[styles.recipient, index < recipients.length - 1 ? styles.recipientDivider : null]}
              >
                <View style={styles.recipientTop}>
                  <Text style={styles.recipientName}>{recipient.name}</Text>
                  {recipient.said ? null : <Text style={styles.unsaid}>{unsaidLabel}</Text>}
                </View>
                {/* 주소는 줄이지 않는다 (DR-81). 길면 줄이 바뀐다 */}
                <Text style={styles.recipientAddress}>{recipient.address}</Text>
              </View>
            ))}
          </View>
        </View>
      ) : null}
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
      {warning ? (
        <View testID="write-card-warning" accessible accessibilityLabel={warning} style={styles.warning}>
          <Icon name="alert" size={ALERT_ICON} color="danger" strokeWidth={RESULT_ICON_STROKE} />
          <Text style={styles.warningLabel}>{warning}</Text>
        </View>
      ) : null}
      {sourceNote ? (
        <View testID="write-card-source" accessible accessibilityLabel={sourceNote} style={styles.source}>
          <Icon name="image" size={SOURCE_ICON} color="muted" strokeWidth={HEADER_ICON_STROKE} />
          <Text style={styles.sourceLabel}>{sourceNote}</Text>
        </View>
      ) : null}
      <Text style={styles.foot}>{foot}</Text>
      {life === "expired" && expiredLabel ? (
        <View testID="write-card-expired" accessible accessibilityLabel={expiredLabel} style={styles.result}>
          <Icon name="clock" size={RESULT_ICON} color="muted" strokeWidth={HEADER_ICON_STROKE} />
          <Text style={styles.resultLabel}>{expiredLabel}</Text>
        </View>
      ) : null}
      {life === "unknown" && unknownLabel ? (
        <View testID="write-card-unknown" accessible accessibilityLabel={unknownLabel} style={styles.unknown}>
          <Icon name="clock" size={UNKNOWN_ICON} color="muted" strokeWidth={HEADER_ICON_STROKE} />
          <Text style={styles.unknownLabel}>{unknownLabel}</Text>
        </View>
      ) : null}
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
              <PillButton label={primary.label} kind={primaryKind} size="md" onPress={primary.onPress} busy={primary.busy} disabled={primaryDisabled} />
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
                disabled={secondaryDisabled}
              />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}
