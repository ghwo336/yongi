import { BlockButton, FactNote, PhotoStrip, RadioRow, Sheet, TextField, color, fontFamily } from "@yongi/ui";
import type { DisputeReason } from "@yongi/shared";
import { AppError } from "@yongi/shared";
import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { dispute as copy, market as marketCopy } from "../../../copy/Market";
import { useServices } from "../../../lib/services";
import { ReadState } from "../../layout/ReadState";
import { useOnline } from "../../net/use-online";
import { useBackAction } from "../../onboarding/hooks/use-back-action";
import { useDeal, useDealAction } from "../hooks/use-market";
import { MAX_PHOTOS, usePhotoUploads } from "../hooks/use-photo-uploads";

const REASONS: readonly DisputeReason[] = ["not_as_described", "broken", "missing_parts", "other"];

/**
 * 이의 걸기 시트 (dispute-sheet.md): 이유를 고르고(처음엔 아무것도 고르지 않아 "이의 걸기" 비활성) 자세한 글과 사진을 붙인다.
 * 받은 뒤 3일 안에만 (기간이 지나 서버가 거절하면 시트를 닫는다, 말은 서버가 대화로). 이미 판정 중이면 시트를 열지 않고 닫는다.
 * 보내는 중에는 끌어 닫기, 뒤로를 막는다. 사진은 올리는 중이면 기다린다.
 */
export function DisputeSheetContainer({ id }: { id: string }) {
  const router = useRouter();
  const online = useOnline();
  const { links } = useServices();
  const deal = useDeal(id);
  const action = useDealAction();
  const uploads = usePhotoUploads();
  const [reason, setReason] = useState<DisputeReason | undefined>(undefined);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);

  const closeRef = useRef<() => void>(() => undefined);
  const { release } = useBackAction(() => closeRef.current());
  const close = (): void => {
    if (sending.current) return;
    release();
    router.back();
  };
  closeRef.current = close;

  // 이미 판정 중이면 시트 대신 서버의 용이 말풍선 (시트를 닫는다)
  useEffect(() => {
    if (deal.data?.status === "disputed") close();
  }, [deal.data?.status]);

  const submit = async (): Promise<void> => {
    if (sending.current || reason === undefined || uploads.uploading) return;
    sending.current = true;
    setBusy(true);
    try {
      await action.dispute(id, { reason, ...(note.trim() !== "" ? { note: note.trim() } : {}), ...(uploads.readyIds.length > 0 ? { photoIds: uploads.readyIds } : {}) });
      sending.current = false;
      close();
      sending.current = true; // 닫힐 때까지 다시 누르지 못한다
    } catch (error) {
      sending.current = false;
      setBusy(false);
      if (error instanceof AppError && error.code === "MARKET_DISPUTE_CLOSED") close(); // 기간 지남: 시트를 닫는다
    }
  };

  const title = deal.data?.listing.title;
  const shown = uploads.items.map((entry) => ({ url: entry.url ?? entry.uri, ...(entry.state === "uploading" ? { uploading: true } : {}), ...(entry.state === "failed" ? { failed: true } : {}) }));
  return (
    <Sheet onClose={close}>
      <View accessibilityLabel={title !== undefined ? title + " " + copy.labelSuffix : undefined} style={styles.body}>
        <ReadState query={deal} hasData={deal.data !== undefined}>
          <Text accessibilityRole="header" style={styles.title}>
            {copy.title}
          </Text>
          <View accessibilityRole="radiogroup" style={styles.reasons}>
            {REASONS.map((value) => (
              <RadioRow key={value} label={copy.reasons[value]} selected={reason === value} disabled={busy} onPress={() => setReason(value)} />
            ))}
          </View>
          <TextField label={copy.noteLabel} multiline placeholder={copy.notePlaceholder} value={note} onChangeText={setNote} />
          <PhotoStrip
            photos={shown}
            {...(!busy && online && uploads.items.length < MAX_PHOTOS ? { canAdd: true, onAdd: () => void uploads.add(0) } : {})}
            onOpen={(index) => {
              const url = shown[index]?.url;
              if (url !== undefined) void links.openExternal(url);
            }}
            onRetry={(index) => uploads.retry(index)}
            help={copy.photoHelp}
            addLabel={marketCopy.addPhoto}
            photoLabel={(n, state) => marketCopy.photo + " " + String(n) + (state === "uploading" ? ", " + marketCopy.photoUploading : state === "failed" ? ", " + marketCopy.photoFailed : "")}
          />
          <FactNote icon="shield" tone="muted" size={12} text={copy.note} />
          <BlockButton size="sheet" label={copy.submit} busy={busy} disabled={reason === undefined || !online || uploads.uploading} onPress={() => void submit()} />
        </ReadState>
      </View>
    </Sheet>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 DisputeSheet 값 그대로).
const styles = StyleSheet.create({
  body: { gap: 14, padding: 20 },
  title: { fontFamily, fontSize: 22, lineHeight: 30, fontWeight: "700", color: color.ink },
  reasons: { gap: 8 },
});
