import React, { useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { fontFamilies, radii, spacing, touchTarget, type Palette } from "../theme";
import type { AuthUser } from "../types";

export function AuthScreen({
  palette,
  onAuthSuccess,
  onLogin,
  onSignup,
}: {
  palette: Palette;
  onAuthSuccess: (token: string, user: AuthUser) => void;
  onLogin: (username: string, password: string) => Promise<{ token: string; user: AuthUser }>;
  onSignup: (username: string, password: string) => Promise<{ token: string; user: AuthUser }>;
}) {
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    const cleanUser = username.trim();
    if (!cleanUser || !password) {
      setError("Please enter both username and password.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = mode === "login" ? await onLogin(cleanUser, password) : await onSignup(cleanUser, password);
      onAuthSuccess(res.token, res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: palette.background }} behavior="padding">
      <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", paddingHorizontal: spacing.xl, paddingVertical: spacing.xxl }} keyboardShouldPersistTaps="handled">
        <View style={{ width: "100%", maxWidth: 420, alignSelf: "center" }}>
          <Text style={{ color: palette.text, fontFamily: fontFamilies.ui, fontSize: 32, fontWeight: "600", textAlign: "center" }}>Granthalaya</Text>
          <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 15, textAlign: "center", marginTop: spacing.xs, marginBottom: spacing.xxl }}>Your private study companion</Text>

          <View style={{ flexDirection: "row", backgroundColor: palette.surfaceMuted, borderRadius: radii.pill, padding: 4, marginBottom: spacing.xl }}>
            {(["login", "signup"] as const).map((tab) => {
              const active = mode === tab;
              return (
                <Pressable
                  key={tab}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  onPress={() => { setMode(tab); setError(""); }}
                  style={{ flex: 1, minHeight: 40, borderRadius: radii.pill, alignItems: "center", justifyContent: "center", backgroundColor: active ? palette.surface : "transparent" }}
                >
                  <Text style={{ color: active ? palette.text : palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 14, fontWeight: active ? "600" : "400" }}>
                    {tab === "login" ? "Sign in" : "Create account"}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 12, marginBottom: spacing.xs }}>USERNAME</Text>
          <TextInput
            accessibilityLabel="Username"
            value={username}
            onChangeText={setUsername}
            autoCapitalize="none"
            autoCorrect={false}
            maxLength={30}
            placeholder="e.g. seeker_108"
            placeholderTextColor={palette.textSecondary}
            style={{ minHeight: touchTarget, borderRadius: radii.card, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, paddingHorizontal: spacing.md, color: palette.text, fontFamily: fontFamilies.ui, fontSize: 15, marginBottom: spacing.md }}
          />

          <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 12, marginBottom: spacing.xs }}>PASSWORD</Text>
          <TextInput
            accessibilityLabel="Password"
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            maxLength={128}
            placeholder={mode === "signup" ? "At least 6 characters" : "Enter your password"}
            placeholderTextColor={palette.textSecondary}
            style={{ minHeight: touchTarget, borderRadius: radii.card, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, paddingHorizontal: spacing.md, color: palette.text, fontFamily: fontFamilies.ui, fontSize: 15, marginBottom: spacing.md }}
          />

          {Boolean(error) && (
            <Text style={{ color: palette.danger, fontFamily: fontFamilies.ui, fontSize: 13, marginBottom: spacing.md }}>{error}</Text>
          )}

          <Pressable
            accessibilityRole="button"
            accessibilityLabel={mode === "login" ? "Sign in" : "Create account"}
            onPress={() => void submit()}
            disabled={loading}
            style={({ pressed }) => ({ minHeight: 50, borderRadius: radii.card, backgroundColor: palette.accent, alignItems: "center", justifyContent: "center", marginTop: spacing.xs, opacity: pressed || loading ? 0.85 : 1 })}
          >
            {loading ? (
              <ActivityIndicator size="small" color={palette.surface} />
            ) : (
              <Text style={{ color: palette.surface, fontFamily: fontFamilies.ui, fontSize: 15, fontWeight: "600" }}>
                {mode === "login" ? "Sign in" : "Create account"}
              </Text>
            )}
          </Pressable>

          <Text style={{ color: palette.textSecondary, fontFamily: fontFamilies.ui, fontSize: 12, textAlign: "center", marginTop: spacing.xl, lineHeight: 18 }}>
            Your conversations stay strictly on your device.
          </Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
