import { FactNote, ListGroup, MenuRow, SpeciesCard, TopBar, color } from "@yongi/ui";
import type { Species } from "@yongi/shared";
import { useRouter } from "expo-router";
import { useRef } from "react";
import { StyleSheet, View } from "react-native";
import { renameYongi, speciesScreen as copy } from "../../../copy/Me";
import { useOnline } from "../../net/use-online";
import { useMe, useUpdateMe } from "../hooks/use-me";

/** 시안 순서 (2 x 2): 꽃, 숲, 물, 별 */
const ORDER: readonly Species[] = ["flower", "forest", "water", "star"];

/**
 * 용이 바꾸기 (species.md): 고른 종이 앱 색이 된다. 응답을 받은 뒤에야 바뀐다 (낙관적으로 먼저 바꾸지 않는다).
 * 이미 고른 종은 누르면 아무 일도 없다. 실패하면 원래 종 그대로 (글 없음). 끊김이면 서버를 부르지 않는다.
 */
export function SpeciesContainer() {
  const router = useRouter();
  const online = useOnline();
  const me = useMe();
  const update = useUpdateMe();
  const sending = useRef(false);
  const current = me.data?.user.species;

  const choose = async (species: Species): Promise<void> => {
    if (species === current || sending.current || !online) return;
    sending.current = true;
    try {
      await update.mutateAsync({ species });
    } catch {
      // 실패: 원래 종 그대로
    } finally {
      sending.current = false;
    }
  };

  return (
    <View style={styles.screen}>
      <TopBar title={copy.title} backLabel={copy.back} onBack={() => router.back()} />
      {/* RenameYongi (DR-65, DR-74): 맨 위 그룹, 종 고르기 위. 아이콘 edit + "이름" + 지금 이름(muted) + chevron */}
      {current !== undefined ? (
        <View style={styles.rename}>
          <ListGroup>
            <MenuRow icon="edit" label={renameYongi.row} {...(me.data?.user.yongiName ? { value: me.data.user.yongiName } : {})} onPress={() => router.push("/me/rename")} />
          </ListGroup>
        </View>
      ) : null}
      <View accessibilityRole="radiogroup" style={styles.grid}>
        {ORDER.map((species) => (
          <View key={species} style={styles.cell}>
            <SpeciesCard
              species={species}
              name={copy.names[species]}
              selected={species === current}
              check={false}
              tag={species === current ? { text: copy.current, tone: "accent" } : { text: copy.change, tone: "muted" }}
              onPress={() => void choose(species)}
            />
          </View>
        ))}
      </View>
      <View style={styles.note}>
        <FactNote tone="muted" size={13} text={copy.note} />
      </View>
    </View>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 Species 값 그대로).
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, paddingTop: 12, paddingHorizontal: 20 },
  cell: { flexGrow: 1, flexBasis: "45%" },
  rename: { paddingTop: 12, paddingHorizontal: 20 },
  note: { paddingTop: 18, paddingHorizontal: 20 },
});
