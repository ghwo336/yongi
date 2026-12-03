import { formatWon } from "@yongi/shared";
import type { PermsService } from "../../perms/perms.service";
import type { LimitsReading, LimitsSource } from "./tool";

/**
 * `get_limits`의 한도 읽기 길: perms의 읽기(`PermsService.read`, 체인 값)를 모델이 읽을 사실 줄로 바꾼다.
 * 숫자는 perms가 체인에서 읽은 값 그대로이고 여기서 계산하지 않는다 (글은 perms가 만든 `text`를 쓴다). 못 읽으면 `known: false`: 한도 숫자를 짓지 않는다.
 * 돈은 `bigint`로만 다룬다 (표시할 때만 원으로).
 */
export function permsLimitsSource(perms: Pick<PermsService, "read">): LimitsSource {
  return {
    async read(userId: string): Promise<LimitsReading> {
      let view;
      try {
        view = await perms.read(userId);
      } catch {
        return { known: false, reason: "체인에서 한도를 읽지 못했다" };
      }
      const perTx = BigInt(view.global.perTxLimit);
      const facts: { label: string; value: string }[] = [
        { label: "한 번에 쓸 수 있는 돈", value: perTx === 0n ? "아직 정하지 않았다" : formatWon(perTx) },
      ];
      if (view.paused.chain) facts.push({ label: "멈춤", value: "지갑이 멈춰 있다" });
      if (view.paused.server) facts.push({ label: "멈춤", value: "서버 쪽 멈춤이 켜져 있다" });
      for (const service of view.services) {
        facts.push({ label: service.name, value: (service.enabled ? "켜짐" : "꺼짐") + ", " + service.text.used + ", 한도 " + service.text.limit + ", 한 번에 " + service.text.perTx });
      }
      for (const service of view.ended) facts.push({ label: service.name, value: "끝남" });
      if (view.services.length === 0) facts.push({ label: "서비스", value: "한도를 정한 서비스가 아직 없다" });
      return { known: true, facts };
    },
  };
}
