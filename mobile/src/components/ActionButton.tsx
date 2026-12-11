import React from "react";
import { Pressable, Text, type StyleProp, type ViewStyle } from "react-native";
import { fontFamilies, radii, spacing, touchTarget, type Palette } from "../theme";

export function ActionButton({ label, onPress, palette, selected = false, disabled = false, style, accessibilityLabel }: {
  label: string;
  onPress: () => void;
  palette: Palette;
  selected?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? label} accessibilityState={{ selected, disabled }} onPress={onPress} disabled={disabled} style={[{
      minHeight: touchTarget, minWidth: touchTarget, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, borderRadius: radii.pill, alignItems: "center", justifyContent: "center",
      backgroundColor: selected ? palette.accentSoft : palette.surfaceMuted, opacity: disabled ? 0.5 : 1,
    }, style]}>
      <Text style={{ color: selected ? palette.accent : palette.text, fontFamily: fontFamilies.ui, fontSize: 14, fontWeight: selected ? "600" : "400" }}>{label}</Text>
    </Pressable>
  );
}
