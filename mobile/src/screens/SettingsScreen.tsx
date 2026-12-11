import React from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import type { AppSettings, FontSizeChoice, ReadingFont, ThemeChoice } from "../types";
import { fontFamilies, radii, spacing, type Palette } from "../theme";
import { ActionButton } from "../components/ActionButton";

const themeChoices: { value: ThemeChoice; label: string }[] = [
  { value: "system", label: "System" }, { value: "light", label: "Light" }, { value: "dark", label: "Dark" },
];
const fontSizeChoices: { value: FontSizeChoice; label: string }[] = [
  { value: "small", label: "Small" }, { value: "medium", label: "Medium" }, { value: "large", label: "Large" }, { value: "extraLarge", label: "XL" },
];
const readingFonts: { value: ReadingFont; label: string }[] = [
  { value: "sans", label: "Sans" }, { value: "serif", label: "Serif" },
];

export function SettingsScreen({ settings, setSettings, draftUrl, setDraftUrl, draftPin, setDraftPin, palette, healthMessage, checking, onTest, onSaveConnection, onClearHistory, onClearSaved }: {
  settings: AppSettings;
  setSettings: (settings: AppSettings) => void;
  draftUrl: string;
  setDraftUrl: (value: string) => void;
  draftPin: string;
  setDraftPin: (value: string) => void;
  palette: Palette;
  healthMessage: string;
  checking: boolean;
  onTest: () => void;
  onSaveConnection: () => void;
  onClearHistory: () => void;
  onClearSaved: () => void;
}) {
  const update = (patch: Partial<AppSettings>) => setSettings({ ...settings, ...patch });
  const section = (title: string, children: React.ReactNode) => <View style={{ marginTop: spacing.xl }}>
    <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 13, fontWeight: "600", marginBottom: spacing.sm, marginLeft: spacing.xs }}>{title}</Text>
    <View style={{ backgroundColor: palette.surface, borderRadius: radii.card, borderWidth: 1, borderColor: palette.border, padding: spacing.lg }}>{children}</View>
  </View>;
  const inputStyle = { minHeight: 50, borderRadius: radii.small, paddingHorizontal: spacing.md, backgroundColor: palette.surfaceMuted, color: palette.text, fontFamily: fontFamilies.ui, borderWidth: 1, borderColor: palette.border, fontSize: 14 } as const;

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: spacing.lg, paddingTop: spacing.xl, paddingBottom: spacing.xxxl }}>
      <Text style={{ color: palette.text, fontFamily: fontFamilies.ui, fontSize: 27, fontWeight: "600" }}>Settings</Text>
      {section("Connection", <>
        <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 12, marginBottom: spacing.xs }}>Backend URL · HTTPS</Text>
        <TextInput accessibilityLabel="Backend URL" value={draftUrl} onChangeText={setDraftUrl} keyboardType="url" autoCapitalize="none" autoCorrect={false} placeholder="https://ask-granthalaya.vercel.app" placeholderTextColor={palette.textSecondary} style={inputStyle} />
        <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 12, marginTop: spacing.md, marginBottom: spacing.xs }}>Library PIN</Text>
        <TextInput accessibilityLabel="Library PIN" value={draftPin} onChangeText={setDraftPin} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="Add your PIN to ask" placeholderTextColor={palette.textSecondary} style={inputStyle} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: spacing.sm, marginTop: spacing.md }}>
          <ActionButton label={checking ? "Checking…" : "Test connection"} palette={palette} onPress={onTest} disabled={checking} />
          <ActionButton label="Save connection" palette={palette} onPress={onSaveConnection} disabled={checking} selected />
        </View>
        {healthMessage ? <Text accessibilityLiveRegion="polite" style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 13, marginTop: spacing.md }}>{healthMessage}</Text> : null}
      </>)}
      {section("Appearance", <>
        <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 13, marginBottom: spacing.sm }}>Theme</Text>
        <View style={{ flexDirection: "row", gap: spacing.xs, backgroundColor: palette.surfaceMuted, borderRadius: radii.pill, padding: spacing.xs, marginBottom: spacing.lg }}>
          {themeChoices.map((item) => <ActionButton key={item.value} label={item.label} palette={palette} selected={settings.theme === item.value} onPress={() => update({ theme: item.value })} style={{ flex: 1, minWidth: 0, backgroundColor: settings.theme === item.value ? palette.surface : "transparent" }} />)}
        </View>
        <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 13, marginBottom: spacing.sm }}>Reading font</Text>
        <View style={{ flexDirection: "row", gap: spacing.xs, backgroundColor: palette.surfaceMuted, borderRadius: radii.pill, padding: spacing.xs, marginBottom: spacing.lg }}>
          {readingFonts.map((item) => <ActionButton key={item.value} label={item.label} palette={palette} selected={settings.readingFont === item.value} onPress={() => update({ readingFont: item.value })} style={{ flex: 1, minWidth: 0, backgroundColor: settings.readingFont === item.value ? palette.surface : "transparent" }} />)}
        </View>
        <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 13, marginBottom: spacing.sm }}>Answer size</Text>
        <View style={{ flexDirection: "row", gap: spacing.xs, backgroundColor: palette.surfaceMuted, borderRadius: radii.pill, padding: spacing.xs }}>
          {fontSizeChoices.map((item) => <ActionButton key={item.value} label={item.label} palette={palette} selected={settings.fontSize === item.value} onPress={() => update({ fontSize: item.value })} style={{ flex: 1, minWidth: 0, backgroundColor: settings.fontSize === item.value ? palette.surface : "transparent" }} />)}
        </View>
      </>)}
      {section("On this device", <>
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.xs }}>
          <Feather name="trash-2" size={17} color={palette.textSecondary} />
          <View style={{ flex: 1 }}><Text style={{ color: palette.text, fontFamily: fontFamilies.ui, fontSize: 14 }}>Conversation history</Text><Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 12, marginTop: spacing.xs }}>Clear all conversations stored here</Text></View>
          <ActionButton label="Clear" palette={palette} onPress={onClearHistory} />
        </View>
        <View style={{ height: 1, backgroundColor: palette.border, marginVertical: spacing.md }} />
        <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.md, paddingVertical: spacing.xs }}>
          <Feather name="bookmark" size={17} color={palette.textSecondary} />
          <View style={{ flex: 1 }}><Text style={{ color: palette.text, fontFamily: fontFamilies.ui, fontSize: 14 }}>Saved answers</Text><Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 12, marginTop: spacing.xs }}>Remove all saved answers</Text></View>
          <ActionButton label="Clear" palette={palette} onPress={onClearSaved} />
        </View>
      </>)}
      <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 13, lineHeight: 20, marginTop: spacing.xl }}>Answers come from your library only. Please verify mantras, procedures and practice details against the original text or with your guru.</Text>
      <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 12, marginTop: spacing.md }}>Ask Granthalaya · Version 1.0.0</Text>
    </ScrollView>
  );
}
