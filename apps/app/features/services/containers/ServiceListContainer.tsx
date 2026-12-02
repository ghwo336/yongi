import { SectionLabel, ServiceRow, TopBar, color, fontFamily, fontSize } from "@yongi/ui";
import type { ServiceView } from "@yongi/shared";
import { useRouter } from "expo-router";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { ReactNode } from "react";
import { services as copy } from "../../../copy/Services";
import { fill } from "../../../lib/fill";
import { ReadState } from "../../layout/ReadState";
import { useMe } from "../../me/hooks/use-me";
import { useServiceList } from "../hooks/use-service-list";

type Group = { label: string; rows: ServiceView[] };

/** `groupLabel`이 같은 행끼리 응답 순서대로 묶는다 (서버가 주지 않은 행은 그리지 않는다). */
export function toGroups(rows: ServiceView[]): Group[] {
  const groups: Group[] = [];
  for (const row of rows) {
    const last = groups[groups.length - 1];
    if (last && last.label === row.groupLabel) last.rows.push(row);
    else groups.push({ label: row.groupLabel, rows: [row] });
  }
  return groups;
}

/**
 * 연결된 서비스 (services.md): 묶음 제목과 행. 연결된 행 중 서버가 끊기 시트 글(`disconnect`)을 준 행만 눌러서 시트가 열린다.
 * "연결"(구글 캘린더 등)은 기기 구글 로그인(OAuth) 모듈이 이 앱에 아직 없어 누르게 하지 않는다 (`onConnect`를 넘기지 않는다, 보고).
 */
export function ServiceListContainer() {
  const router = useRouter();
  const me = useMe();
  const query = useServiceList();
  const rows = query.data?.services;
  const subject = me.data?.user.yongiNameForms?.subject;

  const body = (): ReactNode =>
    rows ? (
      <ScrollView contentContainerStyle={styles.content}>
        {subject !== undefined ? <Text style={styles.desc}>{fill(copy.descTemplate, { subject })}</Text> : null}
        {toGroups(rows).map((group) => (
          <View key={group.label} style={styles.group}>
            <SectionLabel tone="muted" text={group.label} />
            {group.rows.map((row) => (
              <ServiceRow
                key={row.id}
                icon={row.icon}
                name={row.name}
                desc={row.desc}
                connected={row.connected}
                connectedLabel={copy.connected}
                connectLabel={copy.connect}
                {...(row.connected && row.disconnect !== undefined && row.connectionId !== undefined ? { onPress: () => router.push({ pathname: "/me/services/disconnect", params: { id: row.id } }) } : {})}
              />
            ))}
          </View>
        ))}
      </ScrollView>
    ) : null;

  return (
    <View style={styles.screen}>
      <TopBar title={copy.title} backLabel={copy.back} onBack={() => router.back()} />
      <ReadState query={query} hasData={rows !== undefined}>
        {body()}
      </ReadState>
    </View>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 Services 값 그대로).
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { paddingTop: 12, paddingHorizontal: 20, paddingBottom: 40, gap: 16 },
  desc: { fontFamily, fontSize: fontSize.sub, lineHeight: 21, color: color.muted },
  group: { gap: 8 },
});
