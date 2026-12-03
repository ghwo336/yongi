import * as SecureStore from "expo-secure-store";
import { useEffect } from "react";
import { create } from "zustand";
import type { SecureStorage } from "../../lib/session";

/**
 * "서명 창을 연 심부름" 기록 (money-moments.md, structure.md "서명 기록", offline.md 메모). 심부름마다 기기에 남겨 앱을 다시 켜도 유지한다.
 * 끊김 멈춤 카드가 이것으로 "돈은 아직 안 나갔어요"(연 적 없음)와 "결과는 다시 연결되면 알려 드릴게요"(연 적 있음)를 가른다.
 *
 * 저장소는 이미 있는 expo-secure-store다 (앱 의존성에 다른 저장소가 없다). 심부름 id 목록만 담고 비밀은 아니다.
 * 안전한 쪽으로 틀린다: 읽기 전, 읽기 실패, 깨진 기록은 모두 "연 적 있음"으로 본다 (돈이 안 나갔다고 잘못 말하지 않는다).
 * 크기: 가장 최근 `SIGN_RECORD_MAX`개만 남긴다 (SecureStore 값 한 개는 약 2KB가 안전선이라 UUID 36자 기준 40개).
 * 오래된 것부터 밀려나므로 지난 심부름은 "연 적 없음"으로 읽힐 수 있다: 끊김 카드는 마지막으로 진행 중인 심부름만 보므로 닿지 않는다 (추론).
 */
export const SIGN_RECORD_KEY = "yongi.sign_opened";
export const SIGN_RECORD_MAX = 40;

type Status = "idle" | "loading" | "ready" | "lost";
type RecordState = { status: Status; opened: string[] };

export const useSignRecord = create<RecordState>(() => ({ status: "idle", opened: [] }));

let storage: SecureStorage = SecureStore;
let loading: Promise<void> | undefined;
let writes: Promise<void> = Promise.resolve();

/** 시험용: 저장소를 바꾸고 기록을 처음 상태로 */
export function resetSignRecord(next: SecureStorage = SecureStore): void {
  storage = next;
  loading = undefined;
  writes = Promise.resolve();
  useSignRecord.setState({ status: "idle", opened: [] });
}

function parse(raw: string | null): string[] | undefined {
  if (raw === null) return [];
  try {
    const value: unknown = JSON.parse(raw);
    if (Array.isArray(value) && value.every((id) => typeof id === "string")) return value as string[];
  } catch {
    // 깨진 기록
  }
  return undefined;
}

/** 저장된 기록을 메모리로 올린다 (처음 한 번). 못 읽으면 `lost`. */
export function loadSignRecord(): Promise<void> {
  loading ??= (async () => {
    useSignRecord.setState({ status: "loading" });
    let ids: string[] | undefined;
    try {
      ids = parse(await storage.getItemAsync(SIGN_RECORD_KEY));
    } catch {
      ids = undefined;
    }
    // 읽는 동안 새로 남긴 것은 지키고 합친다
    const fresh = useSignRecord.getState().opened;
    useSignRecord.setState(ids === undefined ? { status: "lost" } : { status: "ready", opened: [...ids.filter((id) => !fresh.includes(id)), ...fresh].slice(-SIGN_RECORD_MAX) });
  })();
  return loading;
}

/** 서명 창을 열기 직전에 남긴다. 저장이 실패해도 이번 실행 동안은 메모리에 있다. */
export async function markWindowOpened(errandId: string): Promise<void> {
  const current = useSignRecord.getState().opened;
  if (!current.includes(errandId)) useSignRecord.setState({ opened: [...current, errandId].slice(-SIGN_RECORD_MAX) });
  await loadSignRecord();
  const merged = useSignRecord.getState().opened;
  if (!merged.includes(errandId)) useSignRecord.setState({ opened: [...merged, errandId].slice(-SIGN_RECORD_MAX) });
  writes = writes.then(async () => {
    try {
      await storage.setItemAsync(SIGN_RECORD_KEY, JSON.stringify(useSignRecord.getState().opened));
    } catch {
      // 저장 실패: 다음에 못 읽으면 lost로 안전한 쪽
    }
  });
  await writes;
}

/** 이 심부름으로 서명 창을 연 적이 있나. 읽기 전, 읽기 실패는 참 (안전한 쪽). 읽기 API (순수). */
export function wasWindowOpened(errandId: string): boolean {
  const { status, opened } = useSignRecord.getState();
  return status !== "ready" || opened.includes(errandId);
}

/** 화면용: 처음 쓰일 때 기록을 올리고 바뀌면 다시 그린다 */
export function useWindowOpened(errandId: string | undefined): boolean {
  useEffect(() => {
    void loadSignRecord();
  }, []);
  const status = useSignRecord((s) => s.status);
  const opened = useSignRecord((s) => (errandId !== undefined ? s.opened.includes(errandId) : false));
  return errandId === undefined || status !== "ready" || opened;
}
