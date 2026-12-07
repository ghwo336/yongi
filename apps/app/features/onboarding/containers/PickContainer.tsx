import { BlockButton, SpeciesCard, TextField, TopBar, YongiThemeProvider } from "@yongi/ui";
import { AppError } from "@yongi/shared";
import type { Species } from "@yongi/shared";
import { useRouter } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { common } from "../../../copy/common";
import { pick } from "../../../copy/Pick";
import { KeyboardAvoider } from "../../../lib/keyboard";
import { useMe, useUpdateMe } from "../../me/hooks/use-me";
import { useOnline } from "../../net/use-online";
import { useBackAction } from "../hooks/use-back-action";
import { useGoNext } from "../hooks/use-go-next";
import { OnboardingFrame } from "../layout/OnboardingFrame";
import { ScreenDesc, ScreenTitle } from "../layout/ScreenText";

/** 종 카드 순서(2 x 2)는 시안: 숲, 물, 꽃, 별 */
const ORDER: Species[] = ["forest", "water", "flower", "star"];
const DEFAULT_SPECIES: Species = "flower";

/**
 * Pick, PickGate: 용이 고르기와 이름 (pick.md, pick-gate.md). 뒤로 갈 곳이 없으면(게이트로 바로 옴) TopBar `onBack`을 넘기지 않는다.
 * 카드는 누르는 즉시 선택이 바뀌고 앱 색도 미리 바뀐다 (YongiTheme). 이름을 고치지 않았으면 종을 바꿀 때 이름도 따라간다.
 */
export function PickContainer() {
  const router = useRouter();
  const canGoBack = router.canGoBack();
  const me = useMe();
  const updateMe = useUpdateMe();
  const goNext = useGoNext();
  const initialSpecies = me.data?.user.species ?? DEFAULT_SPECIES;
  const online = useOnline();
  const [selected, setSelected] = useState<Species>(initialSpecies);
  const [nameDraft, setNameDraft] = useState(me.data?.user.yongiName ?? pick.speciesNames[initialSpecies]);
  const [nameEdited, setNameEdited] = useState(me.data?.user.yongiName !== undefined);
  const [saving, setSaving] = useState(false);
  const [nameError, setNameError] = useState<string | undefined>();
  // 게이트로 바로 왔으면(뒤로 없음) 안드로이드 뒤로를 무시한다 (PickGate). 뒤로가 있으면 기본 동작
  const { release } = useBackAction(() => undefined, !canGoBack);

  const choose = (species: Species): void => {
    if (saving) return;
    setSelected(species);
    if (!nameEdited) setNameDraft(pick.speciesNames[species]);
  };

  const save = async (): Promise<void> => {
    if (saving) return;
    setSaving(true);
    setNameError(undefined);
    try {
      await updateMe.mutateAsync({ species: selected, yongiName: nameDraft.trim() });
      await goNext({ beforeLeave: release });
    } catch (error) {
      // 이름 거절은 칸 아래에 서버 글. 그 밖의 저장 실패는 시안이 없어 화면 그대로 (pick.md)
      if (error instanceof AppError && error.code === "VALIDATION" && error.field === "yongiName") setNameError(error.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <YongiThemeProvider species={selected}>
      <KeyboardAvoider>
        <OnboardingFrame
          gap={22}
          head={<TopBar backLabel={common.back} onBack={canGoBack ? () => router.back() : undefined} />}
          bottom={<BlockButton size="md" label={pick.cta} busy={saving} disabled={!online || nameDraft.trim() === ""} onPress={() => void save()} />}
        >
          <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={styles.scroll}>
          <View style={styles.intro}>
            <ScreenTitle text={pick.title.join("\n")} />
            <ScreenDesc text={pick.desc} lineHeight={22} />
          </View>
          <View accessibilityRole="radiogroup" style={styles.grid}>
            {ORDER.map((species) => (
              <View key={species} style={styles.cell}>
                <SpeciesCard species={species} name={pick.speciesNames[species]} selected={species === selected} onPress={() => choose(species)} />
              </View>
            ))}
          </View>
          <TextField
            label={pick.nameLabel}
            value={nameDraft}
            onChangeText={(text) => {
              setNameDraft(text);
              setNameEdited(true);
              setNameError(undefined);
            }}
            error={nameError}
          />
          </ScrollView>
        </OnboardingFrame>
      </KeyboardAvoider>
    </YongiThemeProvider>
  );
}

// DR-34: 임시. 화면 틀과 제목, 설명 부품이 packages/ui에 생기면 이 스타일은 없어진다 (시안 보드 값 그대로).
const styles = StyleSheet.create({
  // 시안 Pick: 내용 칸 gap 22. 작은 화면과 키보드에서 잘리지 않게 스크롤 (값은 그대로)
  scroll: { gap: 22, paddingBottom: 12 },
  intro: { gap: 8 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
  cell: { flexGrow: 1, flexBasis: "45%" },
});
