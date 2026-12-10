import type { ConfirmCard } from "@yongi/shared";
import { HoldMeter, PhotoStrip, RateGroup, StarRating, TagChip, TextButton, VerifiedMark, color, fontFamily, fontSize } from "@yongi/ui";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import { market as copy, photoLabel } from "../../../copy/Market";
import { fill } from "../../../lib/fill";
import { useServices } from "../../../lib/services";
import { useDealAction } from "../../market/hooks/use-market";
import { MAX_PHOTOS, usePhotoUploads } from "../../market/hooks/use-photo-uploads";
import { useTabPagerZone } from "../../layout/tab-pager/pager-context";
import { useOnline } from "../../net/use-online";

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

/** 가로로 넘기는 사진 줄 안에서 시작한 밀기는 줄 것이다. 끝에 닿아도 탭으로 넘기지 않는다 (DR-87) */
function StripZone({ children }: { children: ReactNode }) {
  const zone = useTabPagerZone();
  return <View {...zone}>{children}</View>;
}

export type PhotoStripState = {
  node: ReactNode;
  uploading: boolean;
  /** 이 카드의 사진 줄이 있다 (매물 초안). 없으면 아래 값은 쓰지 않는다 */
  present: boolean;
  /** 올라가 있는 사진 수: 서버가 준 것 + 이 카드에서 올리기가 끝난 것 */
  readyCount: number;
  failed: boolean;
  /** 올리기가 끝난 사진 id (confirm 때 서버로 간다) */
  uploadedIds: string[];
};

/** 사진 줄: 서버가 준 사진 + 이 카드에서 올리는 중인 것. 올라간 사진이 1장 이상이 되기 전에는 "올려 줘"가 꺼지고, 그 뒤 올리는 중에는 기다린다 (DR-89). */
export function usePhotoStrip(card: ConfirmCard): PhotoStripState {
  const { links } = useServices();
  const online = useOnline();
  const uploads = usePhotoUploads();
  const part = card.market;
  if (part?.photos === undefined) return { node: null, uploading: false, present: false, readyCount: 0, failed: false, uploadedIds: [] };

  const serverPhotos = part.photos;
  const total = serverPhotos.length + uploads.items.length;
  const shown = [
    ...serverPhotos.map((photo) => ({ url: photo.url })),
    ...uploads.items.map((entry) => ({ url: entry.url ?? entry.uri, ...(entry.state === "uploading" ? { uploading: true } : {}), ...(entry.state === "failed" ? { failed: true } : {}) })),
  ];
  const canAdd = part.canAddPhoto === true && total < MAX_PHOTOS && online;
  const empty = total === 0;
  return {
    uploading: uploads.uploading,
    present: true,
    readyCount: serverPhotos.length + uploads.items.filter((entry) => entry.state === "ready").length,
    failed: uploads.items.some((entry) => entry.state === "failed"),
    uploadedIds: uploads.readyIds,
    node: (
      <StripZone>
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
        addLabel={empty ? copy.addPhotoEmpty : copy.addPhoto}
        {...(empty ? { emptyTitle: copy.photoEmptyTitle, emptyHelp: copy.photoEmptyHelp } : {})}
        {...(part.fromChatPhotos !== undefined && part.fromChatPhotos > 0 ? { source: fill(copy.fromChatTemplate, { n: String(part.fromChatPhotos) }) } : {})}
        photoLabel={photoLabel}
      />
      </StripZone>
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
 * 별점 물음 (DealDone, 판 밖, 내 중고 거래 상세의 별점 줄). 물음 글은 서버가 조사까지 맞춰 쓴 것 그대로, 거래는 `dealId`. 누른 별까지 바로 채우고 바로 보낸다 (확인 버튼 없음). 실패하면 빈 별로 돌아간다.
 * 별점은 서버가 기억한다 (DR-103): 이미 준 별점(`myRating`)이면 그 별을 채워 보이고 다시 매기지 않는다. 정산 끝 카드가 접히는 것은 서버가 보내는 줄이 한다 (앱이 따로 기억하지 않는다).
 */
export function RatePart({ dealId, question, myRating, group }: { dealId: string | undefined; question: string; myRating?: number; /** 내 중고 거래 상세의 별점 묶음 (DR-106): 따로 묶은 모양과 안내 글, 매긴 뒤 한 줄. 없으면 대화 카드 안의 별점 줄 */ group?: { hint: string; doneLabel: string } }) {
  const deal = useDealAction();
  const online = useOnline();
  const [value, setValue] = useState<0 | 1 | 2 | 3 | 4 | 5>(myRating === undefined ? 0 : (myRating as 1 | 2 | 3 | 4 | 5));
  const sending = useRef(false);
  const rateNow = (stars: 1 | 2 | 3 | 4 | 5): void => {
    if (sending.current || dealId === undefined) return;
    sending.current = true;
    setValue(stars); // 누른 별까지 바로 채운다
    deal
      .rate(dealId, stars)
      .catch(() => setValue(0)) // 실패하면 빈 별로 돌아간다 (실패 알림은 보드에 없다, 보고)
      .finally(() => {
        sending.current = false;
      });
  };
  if (group !== undefined) {
    return <RateGroup value={value} question={question} hint={group.hint} doneLabel={group.doneLabel} disabled={!online || dealId === undefined} starLabel={(n) => fill(copy.starTemplate, { n: String(n) })} onRate={rateNow} />;
  }
  return (
    <View style={styles.rate}>
      <Text style={styles.rateText}>{question}</Text>
      <StarRating
        value={value}
        disabled={!online || dealId === undefined || value > 0}
        starLabel={(n) => fill(copy.starTemplate, { n: String(n) })}
        onRate={rateNow}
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
