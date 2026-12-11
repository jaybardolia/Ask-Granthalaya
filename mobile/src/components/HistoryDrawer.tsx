import React, { useEffect, useMemo, useState } from "react";
import { Alert, Animated, Modal, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Feather from "@expo/vector-icons/Feather";
import type { ConversationThread } from "../types";
import { fontFamilies, motion, radii, spacing, touchTarget, type Palette } from "../theme";

type Destination = "chat" | "saved" | "settings";

function dayGroup(timestamp: number): "Today" | "Yesterday" | "Earlier" {
  const now = new Date();
  const then = new Date(timestamp);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = new Date(then.getFullYear(), then.getMonth(), then.getDate()).getTime();
  if (day === today) return "Today";
  if (day === today - 86_400_000) return "Yesterday";
  return "Earlier";
}

export function HistoryDrawer({ visible, palette, reducedMotion, threads, activeId, onClose, onNew, onOpen, onDelete, onNavigate }: {
  visible: boolean;
  palette: Palette;
  reducedMotion: boolean;
  threads: ConversationThread[];
  activeId: string;
  onClose: () => void;
  onNew: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onNavigate: (destination: Destination) => void;
}) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const [query, setQuery] = useState("");
  const [slide] = useState(() => new Animated.Value(-width));
  const [backdrop] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (visible) {
      // Keep the drawer mounted while its entrance animation runs.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMounted(true);
      if (reducedMotion) { slide.setValue(0); backdrop.setValue(1); }
      else Animated.parallel([
        Animated.timing(slide, { toValue: 0, duration: motion.drawer, useNativeDriver: true }),
        Animated.timing(backdrop, { toValue: 1, duration: motion.drawer, useNativeDriver: true }),
      ]).start();
    } else if (mounted) {
      if (reducedMotion) { slide.setValue(-width); backdrop.setValue(0); setMounted(false); }
      else Animated.parallel([
        Animated.timing(slide, { toValue: -width, duration: motion.standard, useNativeDriver: true }),
        Animated.timing(backdrop, { toValue: 0, duration: motion.standard, useNativeDriver: true }),
      ]).start(({ finished }) => { if (finished) setMounted(false); });
    }
  }, [visible, mounted, reducedMotion, width, slide, backdrop]);

  const groups = useMemo(() => {
    const filtered = threads.filter((thread) => thread.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
    return (["Today", "Yesterday", "Earlier"] as const).map((group) => ({ label: group, items: filtered.filter((thread) => dayGroup(thread.updatedAt) === group) })).filter((group) => group.items.length > 0);
  }, [threads, query]);

  const confirmDelete = (thread: ConversationThread) => Alert.alert("Delete conversation?", "This reflection will be removed from this device.", [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: () => onDelete(thread.id) },
  ]);
  const navigate = (destination: Destination) => { onClose(); onNavigate(destination); };
  if (!mounted) return null;
  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, flexDirection: "row" }}>
        <Animated.View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: palette.overlay, opacity: backdrop }} />
        <Pressable accessibilityRole="button" accessibilityLabel="Close history drawer" onPress={onClose} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
        <Animated.View style={{ width: Math.min(width * 0.86, 360), backgroundColor: palette.surface, borderRightWidth: 1, borderRightColor: palette.border, paddingTop: insets.top + spacing.md, paddingHorizontal: spacing.lg, paddingBottom: Math.max(insets.bottom, spacing.md), transform: [{ translateX: slide }] }}>
          <Pressable accessibilityRole="button" accessibilityLabel="Start a new conversation" onPress={onNew} style={{ minHeight: 52, flexDirection: "row", alignItems: "center", gap: spacing.md, borderRadius: radii.card, backgroundColor: palette.surfaceMuted, paddingHorizontal: spacing.lg }}>
            <Feather name="plus" size={18} color={palette.accent} />
            <Text style={{ color: palette.text, fontFamily: fontFamilies.ui, fontSize: 15, fontWeight: "600" }}>New conversation</Text>
          </Pressable>
          <View style={{ height: spacing.lg }} />
          <View style={{ minHeight: 48, flexDirection: "row", alignItems: "center", gap: spacing.sm, borderRadius: radii.card, backgroundColor: palette.surfaceMuted, paddingHorizontal: spacing.md }}>
            <Feather name="search" size={16} color={palette.textSecondary} />
            <TextInput accessibilityLabel="Search conversations" value={query} onChangeText={setQuery} placeholder="Search history" placeholderTextColor={palette.textSecondary} style={{ flex: 1, color: palette.text, fontFamily: fontFamilies.ui, fontSize: 14, paddingVertical: spacing.sm }} />
          </View>
          <ScrollView style={{ flex: 1, marginTop: spacing.md }} keyboardShouldPersistTaps="handled">
            {groups.map((group) => <View key={group.label}>
              <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 12, fontWeight: "600", marginTop: spacing.lg, marginBottom: spacing.xs }}>{group.label}</Text>
              {group.items.map((thread) => <View key={thread.id} style={{ minHeight: touchTarget, flexDirection: "row", alignItems: "center", borderRadius: radii.small, backgroundColor: thread.id === activeId ? palette.surfaceMuted : "transparent", paddingLeft: spacing.md, paddingRight: spacing.xs }}>
                <Pressable accessibilityRole="button" accessibilityLabel={`Open ${thread.title}`} onPress={() => onOpen(thread.id)} style={{ flex: 1, minHeight: touchTarget, justifyContent: "center" }}>
                  <Text numberOfLines={1} style={{ color: palette.text, fontFamily: fontFamilies.ui, fontSize: 14 }}>{thread.title}</Text>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={`Delete ${thread.title}`} onPress={() => confirmDelete(thread)} style={{ width: touchTarget, height: touchTarget, justifyContent: "center", alignItems: "center" }}>
                  <Feather name="trash-2" size={15} color={palette.textSecondary} />
                </Pressable>
              </View>)}
            </View>)}
            {groups.length === 0 && <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 14, marginTop: spacing.lg }}>No conversations found.</Text>}
          </ScrollView>
          <View style={{ borderTopWidth: 1, borderTopColor: palette.border, paddingTop: spacing.sm, flexDirection: "row", gap: spacing.sm }}>
            <Pressable accessibilityRole="button" accessibilityLabel="Open saved answers" onPress={() => navigate("saved")} style={{ minHeight: touchTarget, flex: 1, borderRadius: radii.small, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm }}>
              <Feather name="bookmark" size={17} color={palette.textSecondary} /><Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 13 }}>Saved</Text>
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Open settings" onPress={() => navigate("settings")} style={{ minHeight: touchTarget, flex: 1, borderRadius: radii.small, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm }}>
              <Feather name="settings" size={17} color={palette.textSecondary} /><Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 13 }}>Settings</Text>
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}
