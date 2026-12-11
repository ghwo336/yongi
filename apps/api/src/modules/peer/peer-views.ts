import { isPeerDone } from "@yongi/shared";
import type { PeerListTab, PeerThreadStatus, PeerThreadView } from "@yongi/shared";

/** 끝남 탭에 가는 상태 (sold, bought, mismatch, closed). 거래 중(trading)과 확인 중(checking)은 진행 중 탭이다 (DR-93). */
export function tabOf(status: PeerThreadStatus): PeerListTab {
  return isPeerDone(status) ? "done" : "live";
}

/** 목록 줄 제목: 물건 이름 + " · {만날 곳}" (DR-91 5절). 만날 곳이 없으면 이름만. */
export function threadTitle(itemTitle: string, place: string | undefined): string {
  const where = place?.trim() ?? "";
  return where === "" ? itemTitle : itemTitle + " · " + where;
}

/** 진행 중은 내 확인 필요 먼저, 그다음 최근 순 (흥정 중은 이야기 중과 같은 자리, DR-109). 끝남은 최근 순. 같으면 id로 고정 (쪽이 겹치거나 빠지지 않게). */
export function sortThreads(threads: readonly PeerThreadView[]): PeerThreadView[] {
  const rank = (t: PeerThreadView): number => (t.status === "needs_you" ? 0 : 1);
  return [...threads].sort((a, b) => rank(a) - rank(b) || b.updatedAtMs - a.updatedAtMs || (a.id < b.id ? -1 : 1));
}

export const PAGE_SIZE = 20;

/** 쪽 나누기: 커서는 건너뛸 개수 (서버가 만든 글). 잘못된 커서는 처음부터. */
export function pageOf<T>(items: readonly T[], cursor: string | undefined): { items: T[]; nextCursor?: string } {
  const parsed = cursor === undefined ? 0 : Number(cursor);
  const start = Number.isInteger(parsed) && parsed >= 0 ? parsed : 0;
  const end = start + PAGE_SIZE;
  return { items: items.slice(start, end), ...(end < items.length ? { nextCursor: String(end) } : {}) };
}
