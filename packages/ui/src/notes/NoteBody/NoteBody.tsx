import { Fragment } from "react";
import { View } from "react-native";
import { Text } from "../../Text";
import { parseBlocks } from "./NoteBody.parse";
import type { Inline } from "./NoteBody.parse";
import { styles } from "./NoteBody.styles";

export type NoteBodyProps = {
  md: string;
  /** [[경로]]를 그릴 글 ("장소 › 엄마 집"). exists=false면 회색 글, 누름 없음. 목록에 없는 경로는 경로 글 그대로 (회색 아님). */
  links?: { path: string; label: string; exists: boolean }[];
  onLink?: (path: string) => void;
};

/** 노트 문서 본문의 좁은 그리기: 점 목록, 굵게, 문단, [[링크]]만. 그 밖의 md는 기호 없이 글로만. */
export function NoteBody({ md, links = [], onLink }: NoteBodyProps) {
  const renderInline = (parts: Inline[]) =>
    parts.map((part, index) => {
      if (part.kind === "bold") {
        return (
          <Text key={index} style={styles.bold}>
            {part.text}
          </Text>
        );
      }
      if (part.kind === "text") return <Fragment key={index}>{part.text}</Fragment>;
      const found = links.find((l) => l.path === part.path);
      if (!found) return <Fragment key={index}>{part.path}</Fragment>;
      if (!found.exists) {
        return (
          <Text key={index} style={styles.linkGone}>
            {found.label}
          </Text>
        );
      }
      return (
        <Text key={index} accessibilityRole="link" onPress={onLink ? () => onLink(part.path) : undefined} style={styles.link}>
          {found.label}
        </Text>
      );
    });

  return (
    <View testID="note-body" style={styles.body}>
      {parseBlocks(md).map((block, blockIndex) =>
        block.kind === "list" ? (
          <View key={blockIndex} testID="note-body-list" accessibilityRole="list" style={styles.list}>
            {block.items.map((item, itemIndex) => (
              <View key={itemIndex} testID="note-body-item" style={styles.item}>
                <View testID="note-body-bullet" style={styles.bullet} />
                <Text style={[styles.text, styles.itemText]}>{renderInline(item)}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text key={blockIndex} style={styles.text}>
            {block.lines.map((line, lineIndex) => (
              <Fragment key={lineIndex}>
                {lineIndex > 0 ? "\n" : null}
                {renderInline(line)}
              </Fragment>
            ))}
          </Text>
        ),
      )}
    </View>
  );
}
