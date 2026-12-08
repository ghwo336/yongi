import { EndedServiceRow, FactNote, PillButton, ServiceLimitCard, TabTitle, YongiNotice, color, fontFamily, fontSize } from "@yongi/ui";
import type { PermsView, ServicePerm } from "@yongi/shared";
import { ServiceId } from "@yongi/shared";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { useRef, useState } from "react";
import type { ComponentRef } from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import type { ReactNode } from "react";
import { paused as pausedCopy, pausedHalf as pausedHalfCopy, perms as copy, permsEmpty as emptyCopy } from "../../../copy/Perms";
import { fill } from "../../../lib/fill";
import { useServices } from "../../../lib/services";
import { usePausePrepare } from "../../errands/hooks/use-errand-actions";
import { ReadState } from "../../layout/ReadState";
import { useTabPagerMomentum } from "../../layout/tab-pager/pager-context";
import { useTabRepress } from "../../layout/tab-press";
import { useMe } from "../../me/hooks/use-me";
import { useOnline } from "../../net/use-online";
import { useSignStore } from "../../sign/sign-store";
import { permsKey, usePerms, usePermsPrepare, useServerUnpause } from "../hooks/use-perms";

/**
 * 내 권한 탭 (perms.md, perms-empty.md, paused.md, paused-half.md): `GET /perms` 한 번으로 갈래를 고른다.
 * 체인 멈춤(`paused.chain`)이면 Paused, 서버만 멈춤이면 PausedHalf, 서비스와 끝난 서비스가 모두 없으면 빈 상태, 그 밖은 Perms.
 * 켜고 끄기와 멈추기는 체인 호출이라 앱이 먼저 값을 바꾸지 않는다: prepare 뒤 서명 화면, 판정 뒤 다시 읽은 값으로 바뀐다.
 * 서버가 거절했거나 서명을 취소하면 화면은 그대로 (알리는 글은 시안에 없다). 카드 누름(서비스 한도 고치기, PermEdit)은 시안 부품이 없어 이 단계에서 열지 않는다.
 */
export function PermsTabContainer() {
  const query = usePerms();
  const data = query.data;
  return (
    <View style={styles.screen}>
      <ReadState query={query} hasData={data !== undefined}>
        {data ? <Branch data={data} refreshing={query.isRefetching} onRefresh={() => void query.refetch()} /> : null}
      </ReadState>
    </View>
  );
}

type FrameProps = { right?: ReactNode; children: ReactNode; refreshing: boolean; onRefresh: () => void; empty?: boolean };

function Frame({ right, children, refreshing, onRefresh, empty = false }: FrameProps) {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  // 내 권한 탭을 다시 누르면 맨 위로 (perms.md "탭 다시 누름")
  const momentum = useTabPagerMomentum();
  useTabRepress("perms", () => scroll.current?.scrollTo({ y: 0, animated: true }));
  return (
    <>
      <View style={styles.header}>
        <TabTitle title={copy.title} {...(right !== undefined ? { right } : {})} />
      </View>
      <ScrollView ref={scroll} testID="perms-scroll" {...momentum} contentContainerStyle={empty ? styles.empty : styles.content} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}>
        {children}
      </ScrollView>
    </>
  );
}

function Branch({ data, refreshing, onRefresh }: { data: PermsView; refreshing: boolean; onRefresh: () => void }) {
  if (data.paused.chain) return <PausedView data={data} refreshing={refreshing} onRefresh={onRefresh} half={false} />;
  if (data.paused.server) return <PausedView data={data} refreshing={refreshing} onRefresh={onRefresh} half />;
  if (data.services.length === 0 && data.ended.length === 0) return <EmptyView refreshing={refreshing} onRefresh={onRefresh} />;
  return <ListView data={data} refreshing={refreshing} onRefresh={onRefresh} />;
}

/** 서비스 한도 카드가 켜는 값을 서버 enum으로 (모르는 서비스는 못 부른다) */
const serviceIdOf = (perm: ServicePerm): ServiceId | undefined => {
  const parsed = ServiceId.safeParse(perm.serviceId);
  return parsed.success ? parsed.data : undefined;
};

function useSignStart() {
  const router = useRouter();
  return (current: Parameters<ReturnType<typeof useSignStore.getState>["begin"]>[0]): void => {
    useSignStore.getState().begin(current);
    router.push("/sign");
  };
}

function ListView({ data, refreshing, onRefresh }: { data: PermsView; refreshing: boolean; onRefresh: () => void }) {
  const router = useRouter();
  const me = useMe();
  const online = useOnline();
  const { haptics } = useServices();
  const prepare = usePermsPrepare();
  const pausePrepare = usePausePrepare();
  const queryClient = useQueryClient();
  const start = useSignStart();
  const [busyService, setBusyService] = useState<string | undefined>(undefined);
  const [stopping, setStopping] = useState(false);
  const working = useRef(false);
  const signing = useSignStore((store) => store.current);
  const signingService = signing?.complete.kind === "perms" ? signing.complete.serviceId : undefined;
  const subject = me.data?.user.yongiNameForms?.subject;

  const toggle = async (perm: ServicePerm, enabled: boolean): Promise<void> => {
    const serviceId = serviceIdOf(perm);
    if (serviceId === undefined || working.current || !online) return;
    working.current = true;
    setBusyService(perm.serviceId);
    // 누른 순간에는 진동하지 않는다: 체인 스위치가 바뀐 것이 판정되면 SignContainer가 선택 진동 (feedback.md)
    try {
      const result = await prepare(serviceId, { enabled });
      if (result.next === "sign") start({ step: result.step, complete: { kind: "perms", serviceId, enabledBefore: perm.enabled } });
      else router.push({ pathname: "/grant/[serviceId]", params: { serviceId } });
    } catch {
      // 서버가 거절했거나 응답을 못 받았다: 값은 원래 그대로 (자동 재시도 없음)
    } finally {
      working.current = false;
      setBusyService(undefined);
    }
  };

  const stopAll = async (): Promise<void> => {
    if (working.current || !online) return;
    working.current = true;
    setStopping(true);
    haptics.impactLight();
    try {
      const step = await pausePrepare(true);
      // 서버 멈춤은 prepare에서 바로 걸린다: 서명을 취소해도 이 탭은 PausedHalf로 바뀌어야 한다
      void queryClient.invalidateQueries({ queryKey: permsKey });
      start({ step, complete: { kind: "pause" } });
    } catch {
      // 거절: 화면 그대로
    } finally {
      working.current = false;
      setStopping(false);
    }
  };

  return (
    <Frame
      refreshing={refreshing}
      onRefresh={onRefresh}
      {...(data.services.length > 0 ? { right: <PillButton kind="secondary" size="sm" label={copy.stopAll} busy={stopping} disabled={!online} onPress={() => void stopAll()} /> } : {})}
    >
      {subject !== undefined ? <Text style={styles.desc}>{fill(copy.descTemplate, { subject })}</Text> : null}
      {data.services.map((perm) => (
        <ServiceLimitCard
          key={perm.serviceId}
          icon={perm.icon}
          name={perm.name}
          until={perm.text.until}
          enabled={perm.enabled}
          usage={{ usedLabel: perm.text.used, limitLabel: perm.text.limit, ratio: perm.ratio }}
          {...(perm.text.memo !== undefined ? { memo: perm.text.memo } : {})}
          toggleBusy={busyService === perm.serviceId || signingService === perm.serviceId}
          switchLabel={fill(copy.switchTemplate, { name: perm.name })}
          onToggle={(value) => void toggle(perm, value)}
          onPress={() => undefined /* PermEdit 시안 부품이 없어 열지 않는다 (보고) */}
        />
      ))}
      {data.ended.map((perm) => (
        <EndedServiceRow
          key={perm.serviceId}
          text={perm.text.ended ?? ""}
          renewLabel={copy.renew}
          onRenew={() => {
            if (online) router.push({ pathname: "/grant/[serviceId]", params: { serviceId: perm.serviceId } });
          }}
        />
      ))}
      <View style={styles.note}>
        <FactNote icon="shield" tone="muted" size={12} text={copy.note} />
      </View>
    </Frame>
  );
}

function EmptyView({ refreshing, onRefresh }: { refreshing: boolean; onRefresh: () => void }) {
  const router = useRouter();
  const me = useMe();
  const user = me.data?.user;
  return (
    <Frame empty refreshing={refreshing} onRefresh={onRefresh}>
      {user?.yongiName && user.species ? (
        <YongiNotice species={user.species} title={fill(emptyCopy.titleTemplate, { name: user.yongiName })} desc={emptyCopy.desc} action={{ label: emptyCopy.action, onPress: () => router.navigate("/") }} />
      ) : null}
    </Frame>
  );
}

function PausedView({ data, refreshing, onRefresh, half }: { data: PermsView; refreshing: boolean; onRefresh: () => void; half: boolean }) {
  const me = useMe();
  const online = useOnline();
  const { haptics } = useServices();
  const pausePrepare = usePausePrepare();
  const serverUnpause = useServerUnpause();
  const queryClient = useQueryClient();
  const start = useSignStart();
  const [busy, setBusy] = useState<"primary" | "secondary" | undefined>(undefined);
  const working = useRef(false);
  const user = me.data?.user;

  const run = async (which: "primary" | "secondary"): Promise<void> => {
    if (working.current || !online) return;
    working.current = true;
    setBusy(which);
    haptics.impactLight();
    try {
      if (which === "secondary") await serverUnpause(); // 서버 멈춤만 푼다 (서명 없음)
      else {
        const step = await pausePrepare(half); // 깨우기(false)는 서명, 마저 멈추기(true)도 서명
        void queryClient.invalidateQueries({ queryKey: permsKey });
        start({ step, complete: { kind: "pause" } });
      }
    } catch {
      // 거절, 실패: 화면 그대로
    } finally {
      working.current = false;
      setBusy(undefined);
    }
  };

  if (!user?.species) return <Frame refreshing={refreshing} onRefresh={onRefresh}>{null}</Frame>;
  return (
    <Frame refreshing={refreshing} onRefresh={onRefresh}>
      {half ? (
        <YongiNotice
          framed
          dim
          species={user.species}
          title={pausedHalfCopy.title}
          desc={pausedHalfCopy.desc}
          action={{ label: pausedHalfCopy.action, busy: busy === "primary", disabled: !online || busy === "secondary", onPress: () => void run("primary") }}
          secondary={{ label: pausedHalfCopy.secondary, disabled: !online || busy === "primary" || busy === "secondary", onPress: () => void run("secondary") }}
        />
      ) : user.yongiNameForms ? (
        <YongiNotice
          framed
          dim
          species={user.species}
          title={fill(pausedCopy.titleTemplate, { subject: user.yongiNameForms.subject })}
          desc={pausedCopy.desc}
          action={{ label: pausedCopy.action, busy: busy === "primary", disabled: !online, onPress: () => void run("primary") }}
        />
      ) : null}
      {data.services.map((perm) => (
        <ServiceLimitCard
          key={perm.serviceId}
          dim
          icon={perm.icon}
          name={perm.name}
          until={perm.text.until}
          enabled={false}
          switchLabel={fill(copy.switchTemplate, { name: perm.name })}
          onToggle={() => undefined}
          onPress={() => undefined}
        />
      ))}
    </Frame>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  /** 시안 Perms header: padding 62px 20px 0 */
  header: { paddingTop: 62, paddingHorizontal: 20 },
  /** 시안 PermsEmpty: 남은 자리 가운데, padding 0 40px 140px */
  empty: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 40, paddingBottom: 140 },
  /** 시안 Perms 내용: padding 18px 20px 110px, gap 10px */
  content: { paddingTop: 18, paddingHorizontal: 20, paddingBottom: 110, gap: 10 },
  /** 시안 Perms 설명: margin 6px 20px 0 (내용 위 18 안에서 머리 아래 6만 띄우고, 카드까지는 18: 줄 사이 10에 8을 더한다) */
  desc: { fontFamily, fontSize: fontSize.sub, color: color.muted, marginTop: -12, marginBottom: 8 },
  /** 시안 Perms 아래 글: padding 0 4px */
  note: { paddingHorizontal: 4 },
});
