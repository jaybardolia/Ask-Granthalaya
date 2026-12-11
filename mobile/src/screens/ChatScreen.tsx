import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Animated, FlatList, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import Feather from "@expo/vector-icons/Feather";
import type { Palette } from "../theme";
import { fontFamilies, iconSizes, motion, radii, spacing, touchTarget } from "../theme";
import type { CategoryOption, ChatMessage, ReadingFont } from "../types";
import { BottomSheet } from "../components/BottomSheet";
import { MessageCard } from "../components/MessageCard";
import { ActionButton } from "../components/ActionButton";

const STARTER_PROMPTS = [
  "What is the Vijñāna Bhairava about?",
  "How do the texts describe Bāṭuka Bhairava?",
  "What does the Svacchanda Tantra teach about Bhairava?",
  "How do Trika texts describe awareness and liberation?",
];

function LoadingIndicator({ palette, reducedMotion }: { palette: Palette; reducedMotion: boolean }) {
  const [dots] = useState(() => [new Animated.Value(0.35), new Animated.Value(0.35), new Animated.Value(0.35)]);
  useEffect(() => {
    if (reducedMotion) return;
    const animations = dots.map((dot, index) => Animated.loop(Animated.sequence([
      Animated.delay(index * 110),
      Animated.timing(dot, { toValue: 1, duration: motion.standard, useNativeDriver: true }),
      Animated.timing(dot, { toValue: 0.35, duration: motion.standard, useNativeDriver: true }),
      Animated.delay((2 - index) * 110),
    ])));
    animations.forEach((animation) => animation.start());
    return () => animations.forEach((animation) => animation.stop());
  }, [dots, reducedMotion]);
  return <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm }}>
    <View style={{ flexDirection: "row", gap: spacing.xs }}>{dots.map((dot, index) => <Animated.View key={index} style={{ width: 5, height: 5, borderRadius: radii.pill, backgroundColor: palette.textSecondary, opacity: reducedMotion ? 0.7 : dot }} />)}</View>
    <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 13 }}>Searching the library…</Text>
  </View>;
}

export function ChatScreen({ messages, palette, answerSize, readingFont, reducedMotion, categoryOptions, selectedCategory, onCategory, input, setInput, onSend, sending, offline, cooldownActive, statusText, validation, savedIds, onSave, onRetry, latestAssistantId, dailyRemaining }: {
  messages: ChatMessage[];
  palette: Palette;
  answerSize: number;
  readingFont: ReadingFont;
  reducedMotion: boolean;
  categoryOptions: CategoryOption[];
  selectedCategory: string;
  onCategory: (category: string) => void;
  input: string;
  setInput: (value: string) => void;
  onSend: (text?: string) => void;
  sending: boolean;
  offline: boolean;
  cooldownActive: boolean;
  statusText: string;
  validation: string;
  savedIds: Set<string>;
  onSave: (message: ChatMessage, question: string) => void;
  onRetry: (question: string) => void;
  latestAssistantId?: string;
  dailyRemaining: number;
}) {
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const [categorySheet, setCategorySheet] = useState(false);
  const currentCategory = categoryOptions.find((category) => category.id === selectedCategory) ?? categoryOptions[0] ?? { id: "ALL", label: "All texts" };

  const renderMessage = ({ item, index }: { item: ChatMessage; index: number }) => {
    const question = item.role === "assistant" ? [...messages.slice(0, index)].reverse().find((message) => message.role === "user")?.content ?? "" : "";
    return <View>
      <MessageCard message={item} palette={palette} answerSize={answerSize} readingFont={readingFont} reducedMotion={reducedMotion} animate={item.id === latestAssistantId} question={question} isSaved={savedIds.has(item.id)} onSave={onSave} onRetry={onRetry} />
    </View>;
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="translate-with-padding" automaticOffset>
      {messages.length === 0 ? (
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: spacing.xl, paddingTop: spacing.xl, paddingBottom: spacing.lg, gap: spacing.md }} keyboardShouldPersistTaps="handled">
          <Text style={{ color: palette.text, fontFamily: fontFamilies.ui, fontSize: 30, fontWeight: "600", textAlign: "center" }}>Granthalaya</Text>
          <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 16, textAlign: "center", marginBottom: spacing.lg }}>Ask about your library.</Text>
          <View style={{ width: "100%", maxWidth: 600, alignSelf: "center", gap: spacing.sm }}>
            {STARTER_PROMPTS.map((prompt) => <Pressable key={prompt} accessibilityRole="button" accessibilityLabel={`Ask: ${prompt}`} onPress={() => onSend(prompt)} style={({ pressed }) => ({ minHeight: touchTarget + spacing.sm, borderRadius: radii.card, backgroundColor: pressed ? palette.accentSoft : palette.surface, borderWidth: 1, borderColor: palette.border, justifyContent: "center", paddingHorizontal: spacing.lg, transform: [{ scale: pressed ? 0.99 : 1 }] })}>
              <Text style={{ color: palette.text, fontFamily: fontFamilies.ui, fontSize: 14, lineHeight: 21 }}>{prompt}</Text>
            </Pressable>)}
          </View>
        </ScrollView>
      ) : (
        <FlatList
          ref={listRef}
          data={messages}
          keyExtractor={(message) => message.id}
          renderItem={renderMessage}
          onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: !reducedMotion })}
          ListFooterComponent={sending ? <LoadingIndicator palette={palette} reducedMotion={reducedMotion} /> : undefined}
          contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing.md, flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
        />
      )}

      {(statusText || validation || offline) && <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm, marginHorizontal: spacing.lg, marginBottom: spacing.sm, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.small, backgroundColor: palette.surfaceMuted }}>
        <Feather name={offline ? "wifi-off" : "info"} size={iconSizes.small} color={palette.textSecondary} />
        <Text accessibilityLiveRegion="polite" style={{ flex: 1, color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 12 }}>{offline ? "You’re offline. Saved reflections remain available." : validation || statusText}</Text>
      </View>}

      <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.xs }}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Choose category. Current: ${currentCategory.label}`} onPress={() => setCategorySheet(true)} style={{ minHeight: touchTarget, alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radii.pill, backgroundColor: palette.surfaceMuted, marginBottom: spacing.sm }}>
          <Feather name="layers" size={14} color={palette.textSecondary} />
          <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 13 }}>{currentCategory.label}</Text>
          <Feather name="chevron-down" size={14} color={palette.textSecondary} />
        </Pressable>
        <View style={{ flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, padding: spacing.sm, minHeight: 60, borderRadius: radii.composer, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, shadowColor: "#000000", shadowOpacity: 0.035, shadowRadius: spacing.sm, shadowOffset: { width: 0, height: 2 }, elevation: 1 }}>
          <TextInput accessibilityLabel="Question about the library" value={input} onChangeText={setInput} placeholder="Ask the library…" placeholderTextColor={palette.textSecondary} multiline maxLength={500} editable={!offline && !sending} textAlignVertical="top" style={{ flex: 1, minHeight: 44, maxHeight: 120, paddingHorizontal: spacing.md, paddingTop: spacing.md, paddingBottom: spacing.sm, color: palette.text, fontFamily: fontFamilies.ui, fontSize: 15, lineHeight: 21 }} />
          {input.length >= 440 && <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 10, alignSelf: "center" }}>{input.trim().length}/500</Text>}
          <Pressable accessibilityRole="button" accessibilityLabel={sending ? "Sending question" : "Send question"} onPress={() => onSend()} disabled={sending || offline || cooldownActive || dailyRemaining <= 0 || !input.trim()} style={({ pressed }) => ({ width: 44, height: 44, borderRadius: radii.pill, alignItems: "center", justifyContent: "center", backgroundColor: sending || offline || cooldownActive || dailyRemaining <= 0 || !input.trim() ? palette.surfaceMuted : palette.accent, opacity: pressed ? 0.82 : 1 })}>
            {sending ? <ActivityIndicator size="small" color={palette.textSecondary} /> : <Feather name="arrow-up" size={19} color={offline || cooldownActive || dailyRemaining <= 0 || !input.trim() ? palette.textSecondary : palette.surface} />}
          </Pressable>
        </View>
        {dailyRemaining <= 3 && <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 11, paddingHorizontal: spacing.md, paddingTop: spacing.xs }}>{dailyRemaining} questions remaining today</Text>}
      </View>

      <BottomSheet visible={categorySheet} onClose={() => setCategorySheet(false)} palette={palette} reducedMotion={reducedMotion} title="Choose a library section">
        <ScrollView contentContainerStyle={{ paddingHorizontal: spacing.xl, paddingBottom: spacing.xl }}>
          {categoryOptions.map((category) => <ActionButton key={category.id} label={category.label} palette={palette} selected={category.id === selectedCategory} onPress={() => { onCategory(category.id); setCategorySheet(false); }} style={{ justifyContent: "flex-start", marginBottom: spacing.sm, borderRadius: radii.small }} />)}
          {categoryOptions.length === 0 && <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 14, paddingBottom: spacing.xl }}>Categories are unavailable right now. You can still ask across all texts.</Text>}
        </ScrollView>
      </BottomSheet>
    </KeyboardAvoidingView>
  );
}
