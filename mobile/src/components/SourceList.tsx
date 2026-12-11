import React, { useState } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import * as Clipboard from "expo-clipboard";
import type { Palette } from "../theme";
import { fontFamilies, radii, spacing, touchTarget } from "../theme";
import { formatCategoryLabel, type ReadingFont, type SourceExcerpt } from "../types";
import { BottomSheet } from "./BottomSheet";
import { RichText } from "./RichText";

export function SourceList({ sources, palette, fontSize, readingFont, reducedMotion }: {
  sources: SourceExcerpt[];
  palette: Palette;
  fontSize: number;
  readingFont: ReadingFont;
  reducedMotion: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  if (!sources.length) return null;

  const copyExcerpt = (key: string, text: string) => {
    void Clipboard.setStringAsync(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1500);
  };

  return (
    <>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open ${sources.length} cited sources`} onPress={() => setOpen(true)} style={{ minHeight: touchTarget, alignSelf: "flex-start", borderRadius: radii.pill, backgroundColor: palette.surfaceMuted, paddingHorizontal: spacing.md, flexDirection: "row", alignItems: "center", gap: spacing.sm, marginTop: spacing.md }}>
        <Feather name="book-open" size={14} color={palette.textSecondary} />
        <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 13 }}>Sources · {sources.length}</Text>
        <Feather name="chevron-right" size={14} color={palette.textSecondary} />
      </Pressable>
      <BottomSheet visible={open} onClose={() => setOpen(false)} palette={palette} reducedMotion={reducedMotion} title={`Sources · ${sources.length}`}>
        <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: spacing.xl }}>
          {sources.map((source, index) => {
            const key = `${source.id}-${index}`;
            const isExpanded = expanded[key] ?? false;
            const preview = source.excerpt.slice(0, 300);
            const hasMore = source.excerpt.length > preview.length || source.excerpt.includes("\n");
            return <View key={key} style={{ borderWidth: 1, borderColor: palette.border, borderRadius: radii.card, padding: spacing.lg, marginBottom: spacing.md, backgroundColor: palette.surface }}>
              <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: spacing.md }}>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: palette.text, fontFamily: fontFamilies.ui, fontSize: 16, fontWeight: "600", lineHeight: 22 }}>{source.book_title}</Text>
                  {Boolean(source.section_heading?.trim()) && (
                    <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 13, lineHeight: 18, marginTop: 2 }}>{source.section_heading}</Text>
                  )}
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Copy source excerpt" onPress={() => copyExcerpt(key, source.excerpt)} style={{ minWidth: touchTarget, minHeight: touchTarget, alignItems: "center", justifyContent: "center", marginTop: -spacing.sm }}>
                  <Feather name={copiedKey === key ? "check" : "copy"} size={16} color={copiedKey === key ? palette.accent : palette.textSecondary} />
                </Pressable>
              </View>
              <Text style={{ alignSelf: "flex-start", color: palette.accent, fontFamily: fontFamilies.ui, fontSize: 12, backgroundColor: palette.accentSoft, borderRadius: radii.pill, overflow: "hidden", paddingHorizontal: spacing.md, paddingVertical: spacing.xs, marginTop: spacing.xs, marginBottom: spacing.md }}>{formatCategoryLabel(source.category)}</Text>
              <Pressable onLongPress={() => copyExcerpt(key, source.excerpt)} accessibilityLabel="Long press to copy source excerpt">
                <RichText text={isExpanded ? source.excerpt : preview} color={palette.textSecondary} fontSize={fontSize * 0.9} selectable readingFont={readingFont} />
              </Pressable>
              {hasMore && <Pressable accessibilityRole="button" accessibilityLabel={isExpanded ? "Show less of source" : "Show more of source"} onPress={() => setExpanded((current) => ({ ...current, [key]: !isExpanded }))} style={{ minHeight: touchTarget, justifyContent: "center", alignSelf: "flex-start" }}>
                <Text style={{ color: palette.accent, fontFamily: fontFamilies.ui, fontSize: 13 }}>{isExpanded ? "Show less" : "Show more"}</Text>
              </Pressable>}
            </View>;
          })}
        </ScrollView>
      </BottomSheet>
    </>
  );
}
