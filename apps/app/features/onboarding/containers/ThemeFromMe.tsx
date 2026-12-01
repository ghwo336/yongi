import { YongiThemeProvider } from "@yongi/ui";
import type { ReactNode } from "react";
import { useMe } from "../../me/hooks/use-me";

/** 앱 강조색은 내 용이의 종을 따른다 (YongiTheme, 켜는 곳 하나). 종이 없으면 시안 값(꽃). 서버를 부르지 않고 캐시만 읽는다. */
export function ThemeFromMe({ children }: { children: ReactNode }) {
  const me = useMe({ enabled: false });
  return <YongiThemeProvider species={me.data?.user.species ?? "flower"}>{children}</YongiThemeProvider>;
}
