import { Image, View } from "react-native";
import type { IconName } from "@yongi/shared";
import { Text } from "../../Text";
import { PressableRow } from "../../press";
import { IconBox } from "../../base/IconBox";
import { KindTag } from "../../base/KindTag";
import { PulseDots } from "../../base/PulseDots";
import { StatusTag } from "../../base/StatusTag";
import { useYongiTheme } from "../../base/theme";
import { STATUS_DOT, styles } from "./ErrandRow.styles";

export type ErrandRowStatus = {
  label: string;
  tone: "muted" | "danger" | "accent";
  /** 중고 줄 꼬리표 모양 (DR-110): dot은 회색 점 + 12/600 muted (찾는 중, 흥정 중), pill은 꽃색 글 + 연한 바탕 (내 확인 필요). 없으면 글자만 */
  shape?: "dot" | "pill";
};

export type ErrandRowProps = {
  icon: IconName;
  title: string;
  sub: string;
  amount?: string;
  status: ErrandRowStatus;
  struck?: boolean;
  /** 환불됐다는 꼬리표 (DR-72, DR-100): 금액 아래 오른쪽, good 글 + goodTint 바탕. 있으면 금액은 muted 취소선이고 상태 글("취소됨")은 뺀다 */
  amountTag?: string;
  /** 종류 꼬리표 글 (DR-110): 제목 앞 KindTag. 서버가 준다 */
  kindLabel?: string;
  /** 왼쪽 사진 44 모서리 12 (중고 줄의 매물 사진, DR-110). 없으면 아이콘 상자 */
  thumbUrl?: string;
  onPress: () => void;
};

/**
 * 내역 한 줄: 아이콘 상자(또는 매물 사진), 종류 꼬리표 + 이름(한 줄), 설명(한 줄), 금액, 상태 꼬리표. 못 감이면 금액에 취소선과 회색.
 * "{종류}, {이름}, {금액}, {상태}"로 읽힌다.
 */
export function ErrandRow({ icon, title, sub, amount, amountTag, status, struck, kindLabel, thumbUrl, onPress }: ErrandRowProps) {
  const theme = useYongiTheme();
  const label = [kindLabel, title, amount, amountTag ?? status.label].filter(Boolean).join(", ");
  let tag = <StatusTag label={status.label} tone={status.tone} />;
  if (status.shape === "pill") {
    tag = (
      <View testID="errand-status-pill" style={[styles.pill, { backgroundColor: theme.accentTint }]}>
        <Text style={[styles.pillText, { color: theme.accent }]}>{status.label}</Text>
      </View>
    );
  } else if (status.shape === "dot") {
    tag = (
      <View testID="errand-status-dot" style={styles.dotRow}>
        <PulseDots size={STATUS_DOT} count={1} tone="muted" />
        <Text style={styles.dotText}>{status.label}</Text>
      </View>
    );
  }
  return (
    <PressableRow accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={styles.row}>
      {thumbUrl ? (
        <View testID="errand-thumb" style={styles.thumb}>
          <Image source={{ uri: thumbUrl }} accessible={false} resizeMode="cover" style={styles.thumbImage} />
        </View>
      ) : (
        <IconBox icon={icon} tone="gray" size={44} />
      )}
      <View style={styles.texts}>
        <View style={styles.head}>
          {kindLabel ? <KindTag label={kindLabel} /> : null}
          <Text numberOfLines={1} style={styles.title}>
            {title}
          </Text>
        </View>
        <Text numberOfLines={1} style={styles.sub}>
          {sub}
        </Text>
      </View>
      <View style={styles.right}>
        {amount ? <Text style={[styles.amount, struck || amountTag ? styles.amountStruck : null]}>{amount}</Text> : null}
        {amountTag ? <Text testID="errand-amount-tag" style={styles.amountTag}>{amountTag}</Text> : null}
        {amountTag ? null : tag}
      </View>
    </PressableRow>
  );
}
