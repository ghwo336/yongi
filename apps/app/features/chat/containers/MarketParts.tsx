import type { ConfirmCard } from "@yongi/shared";
import { HoldMeter, PhotoStrip, StarRating, TagChip, TextButton, VerifiedMark, color, fontFamily, fontSize } from "@yongi/ui";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { market as copy } from "../../../copy/Market";
import { fill } from "../../../lib/fill";
import { useServices } from "../../../lib/services";
import { useMarketMine } from "../../market/hooks/use-market";
import { MAX_PHOTOS, usePhotoUploads } from "../../market/hooks/use-photo-uploads";
import { useOnline } from "../../net/use-online";
import { useCardAction } from "../hooks/use-card-action";

const MINUTE = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

/** 1분마다 다시 센다 (남은 날, hold.md). 움직임 없이 값만 바뀐다. */
function useNow(everyMs: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), everyMs);
    return () => clearInterval(timer);
  }, [everyMs]);
  return now;
}

/** 남은 날 글: 하루 안이면 시간, 아니면 일 (서버가 준 hold 구간을 앱이 센다). */
export function holdLeftText(endsAtMs: number, nowMs: number): string {
  const left = Math.max(0, endsAtMs - nowMs);
  return left < DAY ? fill(copy.holdHoursTemplate, { h: String(Math.max(1, Math.ceil(left / HOUR))) }) : fill(copy.holdDaysTemplate, { n: String(Math.ceil(left / DAY)) });
}

/** 사진 줄: 서버가 준 사진 + 이 카드에서 올리는 중인 것. 올리는 중에는 카드의 주 버튼이 기다린다. */
export function usePhotoStrip(card: ConfirmCard): { node: ReactNode; uploading: boolean } {
  const { links } = useServices();
  const online = useOnline();
  const uploads = usePhotoUploads();
  const part = card.market;
  if (part?.photos === undefined) return { node: null, uploading: false };

  const serverPhotos = part.photos;
  const total = serverPhotos.length + uploads.items.length;
  const shown = [
    ...serverPhotos.map((photo) => ({ url: photo.url })),
    ...uploads.items.map((entry) => ({ url: entry.url ?? entry.uri, ...(entry.state === "uploading" ? { uploading: true } : {}), ...(entry.state === "failed" ? { failed: true } : {}) })),
  ];
  const canAdd = part.canAddPhoto === true && total < MAX_PHOTOS && online;
  return {
    uploading: uploads.uploading,
    node: (
      <PhotoStrip
        photos={shown}
        {...(canAdd ? { canAdd: true, onAdd: () => void uploads.add(serverPhotos.length) } : {})}
        onOpen={(index) => {
          const url = shown[index]?.url;
          if (url !== undefined) void links.openExternal(url); // 크게 보기는 OS 기본 (앱 화면 없음)
        }}
        onRetry={(index) => {
          if (online) uploads.retry(index - serverPhotos.length);
        }}
        addLabel={copy.addPhoto}
        photoLabel={(n, state) => copy.photo + " " + String(n) + (state === "uploading" ? ", " + copy.photoUploading : state === "failed" ? ", " + copy.photoFailed : "")}
      />
    ),
  };
}

/** 받은 뒤 3일 남은 칸 (DealHold). */
export function HoldPart({ hold }: { hold: { startedAtMs: number; endsAtMs: number } }) {
  const now = useNow(MINUTE);
  const span = Math.max(1, hold.endsAtMs - hold.startedAtMs);
  return <HoldMeter label={copy.holdLabel} left={holdLeftText(hold.endsAtMs, now)} progress={(now - hold.startedAtMs) / span} />;
}

/**
 * 별점 물음 (DealDone, 판 밖). 누른 별까지 바로 채우고 바로 보낸다 (확인 버튼 없음). 실패하면 빈 별로 돌아간다.
 * 거래 번호는 카드에 없어 내 거래 목록에서 이 심부름의 거래를 찾는다 (못 찾으면 누를 수 없다, 보고).
 */
export function RatePart({ itemKey, card, name }: { itemKey: string; card: ConfirmCard; name: string }) {
  const mine = useMarketMine();
  const run = useCardAction(card.errandId);
  const online = useOnline();
  const [value, setValue] = useState<0 | 1 | 2 | 3 | 4 | 5>(0);
  const sending = useRef(false);
  const dealId = mine.data?.deals.find((deal) => deal.listing.errandId === card.errandId)?.id;
  return (
    <View style={styles.rate}>
      <Text style={styles.rateText}>{fill(copy.rateTemplate, { name })}</Text>
      <StarRating
        value={value}
        disabled={!online || dealId === undefined || value > 0}
        starLabel={(n) => fill(copy.starTemplate, { n: String(n) })}
        onRate={(stars) => {
          if (sending.current || dealId === undefined) return;
          sending.current = true;
          setValue(stars);
          void run({ do: "market", op: "rate", dealId, stars }, { cardKey: itemKey, button: "rate", label: fill(copy.starTemplate, { n: String(stars) }) }).finally(() => {
            sending.current = false;
          });
        }}
      />
    </View>
  );
}

/** 조건 알약 줄 (WantDraft, 누름 없음). */
export function ConditionChips({ conditions }: { conditions: string[] }) {
  if (conditions.length === 0) return null;
  return (
    <View style={styles.chips}>
      {conditions.map((condition, index) => (
        <TagChip key={String(index)} label={condition} />
      ))}
    </View>
  );
}

export const verifiedMark = (): ReactNode => <VerifiedMark label={copy.verified} />;

export function ReceiptButton({ url }: { url: string }) {
  const { links } = useServices();
  return <TextButton icon="shield" tone="accent" label={copy.receipt} onPress={() => void links.openExternal(url)} />;
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로: 알약 사이 6, 물음 14).
const styles = StyleSheet.create({
  chips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  rate: { gap: 8 },
  rateText: { fontFamily, fontSize: fontSize.sub, color: color.ink },
});
