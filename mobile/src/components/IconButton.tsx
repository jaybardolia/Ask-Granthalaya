import React from "react";
import { Pressable, type StyleProp, type ViewStyle } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { radii, touchTarget, type Palette } from "../theme";

export function IconButton({ icon, label, palette, onPress, disabled = false, style, size = 20, color }: {
  icon: keyof typeof Feather.glyphMap;
  label: string;
  palette: Palette;
  onPress: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  size?: number;
  color?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled }} onPress={onPress} disabled={disabled} style={({ pressed }) => [
      { width: touchTarget, height: touchTarget, alignItems: "center", justifyContent: "center", borderRadius: radii.pill, opacity: disabled ? 0.42 : pressed ? 0.62 : 1, transform: [{ scale: pressed ? 0.98 : 1 }] },
      style,
    ]}>
      <Feather name={icon} size={size} color={color ?? palette.textSecondary} />
    </Pressable>
  );
}
