import React, { useState } from "react";
import { FlatList, Pressable, Share, Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import * as Clipboard from "expo-clipboard";
import type { Palette } from "../theme";
import { fontFamilies, radii, spacing, touchTarget } from "../theme";
import type { ReadingFont, SavedAnswer } from "../types";
import { ActionButton } from "../components/ActionButton";
import { RichText } from "../components/RichText";
import { SourceList } from "../components/SourceList";

export function SavedScreen({ answers, palette, answerSize, readingFont, reducedMotion, onRemove }: {
  answers: SavedAnswer[];
  palette: Palette;
  answerSize: number;
  readingFont: ReadingFont;
  reducedMotion: boolean;
  onRemove: (id: string) => void;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const copyAnswer = (id: string, text: string) => {
    void Clipboard.setStringAsync(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId((curr) => (curr === id ? null : curr)), 1500);
  };
  const opened = answers.find((item) => item.id === openId);
  if (opened) return (
    <View style={{ flex: 1, paddingHorizontal: spacing.xl, paddingTop: spacing.lg }}>
      <Pressable accessibilityRole="button" accessibilityLabel="Back to saved answers" onPress={() => setOpenId(null)} style={{ minHeight: touchTarget, justifyContent: "center", alignSelf: "flex-start" }}>
        <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 14 }}>‹ Saved answers</Text>
      </Pressable>
      <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 12, marginTop: spacing.md, marginBottom: spacing.xs }}>QUESTION</Text>
      <RichText text={opened.question} color={palette.text} fontSize={answerSize * 0.9} selectable readingFont={readingFont} />
      <View style={{ height: spacing.lg }} />
      <FlatList data={[opened]} keyExtractor={(item) => item.id} renderItem={({ item }) => <View>
        <RichText text={item.answer} color={palette.text} fontSize={answerSize} selectable readingFont={readingFont} />
        <SourceList sources={item.sources} palette={palette} fontSize={answerSize} readingFont={readingFont} reducedMotion={reducedMotion} />
        <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.md }}>
          <ActionButton label={copiedId === item.id ? "Copied" : "Copy"} palette={palette} onPress={() => copyAnswer(item.id, item.answer)} />
          <ActionButton label="Share" palette={palette} onPress={() => void Share.share({ message: item.answer })} />
          <ActionButton label="Remove" palette={palette} onPress={() => { onRemove(item.id); setOpenId(null); }} />
        </View>
      </View>} />
    </View>
  );

  return (
    <FlatList
      data={answers}
      keyExtractor={(item) => item.id}
      contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing.xl, flexGrow: 1 }}
      ListEmptyComponent={<View style={{ flex: 1, justifyContent: "center", alignItems: "center", padding: spacing.xl }}><Feather name="bookmark" size={22} color={palette.textSecondary} /><Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 14, marginTop: spacing.md }}>Saved answers will appear here.</Text></View>}
      renderItem={({ item }) => <View style={{ paddingVertical: spacing.md, borderBottomWidth: 1, borderBottomColor: palette.border }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Open saved answer: ${item.question}`} onPress={() => setOpenId(item.id)} style={{ minHeight: touchTarget, justifyContent: "center", borderRadius: radii.small }}>
          <Text numberOfLines={2} style={{ color: palette.text, fontFamily: fontFamilies.ui, fontSize: 15 }}>{item.question}</Text>
          <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 12, marginTop: spacing.xs }}>{item.sources.length} sources · {new Date(item.savedAt).toLocaleDateString()}</Text>
        </Pressable>
        <View style={{ flexDirection: "row", gap: spacing.sm, marginTop: spacing.xs }}>
          <ActionButton label={copiedId === item.id ? "Copied" : "Copy"} palette={palette} onPress={() => copyAnswer(item.id, item.answer)} />
          <ActionButton label="Share" palette={palette} onPress={() => void Share.share({ message: item.answer })} />
          <ActionButton label="Remove" palette={palette} onPress={() => onRemove(item.id)} />
        </View>
      </View>}
    />
  );
}
