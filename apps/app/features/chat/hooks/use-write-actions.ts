import { API_ROUTES } from "@yongi/shared";
import type { ResponseBody } from "@yongi/shared";
import { useCallback } from "react";
import { forgetIdempotencyKey, idempotencyKeyFor } from "../../../lib/idempotency";
import { runKeyed } from "../../../lib/keyed";
import { useServices } from "../../../lib/services";

export type WriteConfirmResult = ResponseBody<typeof API_ROUTES.writesConfirm>;

/** 같은 쓰기 같은 토큰은 같은 키 (사람이 다시 누르면 같은 키, 서버가 첫 결과를 돌려준다). */
export const writeConfirmOperation = (writeId: string, consentToken: string): string => "write-confirm:" + writeId + ":" + consentToken;

/**
 * `POST /writes/:writeId/confirm` (쓰기의 유일한 입구). 확인 토큰은 서버가 카드나 결과 사건에 준 것을 그대로 돌려보낸다. 보낼 내용은 보내지 않는다.
 * 응답을 네트워크 오류로 못 받았을 때만 같은 키로 한 번 다시 묻는다 (CLAUDE.md 9의 예외, 새 실행이 아니다). 그 밖의 자동 재시도는 없다.
 */
export function useWriteConfirm() {
  const { api } = useServices();
  return useCallback(
    (input: { writeId: string; consentToken: string }): Promise<WriteConfirmResult> =>
      runKeyed(writeConfirmOperation(input.writeId, input.consentToken), (key) =>
        api.call(API_ROUTES.writesConfirm, { params: { writeId: input.writeId }, body: { consentToken: input.consentToken }, idempotencyKey: key }),
      ),
    [api],
  );
}

/** `POST /writes/:writeId/decline`. reason `edit`이면 서버가 "어떻게 고칠까용?"을 대화에 올린다. */
export function useWriteDecline() {
  const { api } = useServices();
  return useCallback(
    async (input: { writeId: string; reason?: "edit" }): Promise<void> => {
      const operation = "write-decline:" + input.writeId;
      try {
        await api.call(API_ROUTES.writesDecline, { params: { writeId: input.writeId }, body: input.reason === undefined ? {} : { reason: input.reason }, idempotencyKey: idempotencyKeyFor(operation) });
        forgetIdempotencyKey(operation);
      } catch (error) {
        if (!(error instanceof Error && error.name === "ApiNetworkError")) forgetIdempotencyKey(operation);
        throw error;
      }
    },
    [api],
  );
}
