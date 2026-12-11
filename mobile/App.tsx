import React, { useEffect } from "react";
import { Text, View } from "react-native";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import NotoSerifRegular from "@expo-google-fonts/noto-serif/400Regular/NotoSerif_400Regular.ttf";
import NotoSerifDevanagariRegular from "@expo-google-fonts/noto-serif-devanagari/400Regular/NotoSerifDevanagari_400Regular.ttf";
import NotoSansRegular from "@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf";
import NotoSansDevanagariRegular from "@expo-google-fonts/noto-sans-devanagari/400Regular/NotoSansDevanagari_400Regular.ttf";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { AppShell } from "./src/screens/AppShell";
import { palettes } from "./src/theme";

void SplashScreen.preventAutoHideAsync();

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    NotoSans: NotoSansRegular,
    NotoSansDevanagari: NotoSansDevanagariRegular,
    NotoSerif: NotoSerifRegular,
    NotoSerifDevanagari: NotoSerifDevanagariRegular,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) void SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);

  if (!fontsLoaded) return null;
  if (fontError) return <View style={{ flex: 1, backgroundColor: palettes.light.background, alignItems: "center", justifyContent: "center", padding: 28 }}><Text style={{ color: palettes.light.text, fontSize: 16, lineHeight: 24, textAlign: "center" }}>The reading fonts could not be loaded. Please restart the app.</Text></View>;
  return (
    <SafeAreaProvider>
      <KeyboardProvider>
        <AppShell />
      </KeyboardProvider>
    </SafeAreaProvider>
  );
}
