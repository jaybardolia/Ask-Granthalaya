import React, { useEffect } from "react";
import { Text, View } from "react-native";
import { useFonts } from "expo-font";
import * as SplashScreen from "expo-splash-screen";
import NotoSerifRegular from "@expo-google-fonts/noto-serif/400Regular/NotoSerif_400Regular.ttf";
import NotoSerifBold from "@expo-google-fonts/noto-serif/700Bold/NotoSerif_700Bold.ttf";
import NotoSerifItalic from "@expo-google-fonts/noto-serif/400Regular_Italic/NotoSerif_400Regular_Italic.ttf";
import NotoSerifDevanagariRegular from "@expo-google-fonts/noto-serif-devanagari/400Regular/NotoSerifDevanagari_400Regular.ttf";
import NotoSerifDevanagariBold from "@expo-google-fonts/noto-serif-devanagari/700Bold/NotoSerifDevanagari_700Bold.ttf";
import NotoSansRegular from "@expo-google-fonts/noto-sans/400Regular/NotoSans_400Regular.ttf";
import NotoSansBold from "@expo-google-fonts/noto-sans/700Bold/NotoSans_700Bold.ttf";
import NotoSansItalic from "@expo-google-fonts/noto-sans/400Regular_Italic/NotoSans_400Regular_Italic.ttf";
import NotoSansDevanagariRegular from "@expo-google-fonts/noto-sans-devanagari/400Regular/NotoSansDevanagari_400Regular.ttf";
import NotoSansDevanagariBold from "@expo-google-fonts/noto-sans-devanagari/700Bold/NotoSansDevanagari_700Bold.ttf";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppShell } from "./src/screens/AppShell";
import { palettes } from "./src/theme";

void SplashScreen.preventAutoHideAsync();

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    NotoSans: NotoSansRegular,
    NotoSansBold,
    NotoSansItalic,
    NotoSansDevanagari: NotoSansDevanagariRegular,
    NotoSansDevanagariBold,
    NotoSerif: NotoSerifRegular,
    NotoSerifBold,
    NotoSerifItalic,
    NotoSerifDevanagari: NotoSerifDevanagariRegular,
    NotoSerifDevanagariBold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) void SplashScreen.hideAsync();
  }, [fontsLoaded, fontError]);

  if (fontError) return <View style={{ flex: 1, backgroundColor: palettes.light.background, alignItems: "center", justifyContent: "center", padding: 28 }}><Text style={{ color: palettes.light.text, fontSize: 16, lineHeight: 24, textAlign: "center" }}>The reading fonts could not be loaded. Please restart the app.</Text></View>;
  if (!fontsLoaded) return null;
  return (
    <SafeAreaProvider>
      <AppShell />
    </SafeAreaProvider>
  );
}
