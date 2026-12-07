import { SheetFail, SheetLoading } from "@yongi/ui";
import type { ReactNode } from "react";
import { common } from "../../copy/common";
import { useOnline } from "../net/use-online";
import { LOADING_AFTER_MS, useAfterDelay } from "./ReadState";

type ReadQuery = { isPending: boolean; isError: boolean; isFetching?: boolean; refetch: () => unknown };

/**
 * 시트 안 읽기 상태 (MoreStates 보드, DR-40): ReadState와 같은 규칙(데이터가 있으면 그것, 없이 300ms 넘게 기다리면 점, 실패하면 한 줄과 "다시 시도")이고
 * 모양만 시트 안 것이다 (화면용 StateLoading, StateFail 대신). 끊김이면 "다시 시도"는 비활성이다. 자동으로 다시 하지 않는다.
 */
export function SheetReadState({ query, hasData, children }: { query: ReadQuery; hasData: boolean; children: ReactNode }) {
  const online = useOnline();
  const retrying = query.isError && query.isFetching === true;
  const slow = useAfterDelay((query.isPending || retrying) && !hasData, LOADING_AFTER_MS);
  if (hasData) return <>{children}</>;
  if (query.isError && !retrying) return <SheetFail label={common.sheetFailed} retryLabel={common.retry} disabled={!online} onRetry={() => void query.refetch()} />;
  return slow ? <SheetLoading label={common.sheetLoading} /> : null;
}
