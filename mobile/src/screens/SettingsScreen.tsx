import React from "react";
import { ScrollView, Text, TextInput, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import type { AppSettings, AuthUser, FontSizeChoice, ReadingFont, ThemeChoice } from "../types";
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

export function SettingsScreen({ settings, setSettings, user, accessCode, setAccessCode, redeemMessage, redeeming, onRedeemCode, onLogout, palette, onClearHistory, onClearSaved }: {
  settings: AppSettings;
  setSettings: (settings: AppSettings) => void;
  user: AuthUser;
  accessCode: string;
  setAccessCode: (value: string) => void;
  redeemMessage: string;
  redeeming: boolean;
  onRedeemCode: () => void;
  onLogout: () => void;
  palette: Palette;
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
      {section("Account", <>
        <Text style={{ color: palette.text, fontFamily: fontFamilies.ui, fontSize: 16, fontWeight: "600" }}>@{user.username}</Text>
        <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 13, marginTop: spacing.xs }}>
          {user.isUnlimited ? "Unlimited access" : `30 messages / day${user.dailyRemaining !== null ? ` · ${user.dailyRemaining} left today` : ""}`}
        </Text>
        {!user.isUnlimited && (
          <View style={{ marginTop: spacing.lg }}>
            <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 12, marginBottom: spacing.xs }}>Unlock unlimited access</Text>
            <View style={{ flexDirection: "row", gap: spacing.sm, alignItems: "center" }}>
              <TextInput accessibilityLabel="Access code" value={accessCode} onChangeText={setAccessCode} autoCapitalize="none" autoCorrect={false} placeholder="Enter access code" placeholderTextColor={palette.textSecondary} style={[inputStyle, { flex: 1 }]} />
              <ActionButton label={redeeming ? "Applying…" : "Apply"} palette={palette} onPress={onRedeemCode} disabled={redeeming || !accessCode.trim()} selected />
            </View>
            {redeemMessage ? <Text accessibilityLiveRegion="polite" style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 13, marginTop: spacing.sm }}>{redeemMessage}</Text> : null}
          </View>
        )}
        <View style={{ marginTop: spacing.lg, alignItems: "flex-start" }}>
          <ActionButton label="Log out" palette={palette} onPress={onLogout} />
        </View>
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
