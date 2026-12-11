import React, { useEffect, useMemo, useState } from "react";
import { Animated, Modal, PanResponder, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { fontFamilies, motion, radii, spacing, touchTarget, type Palette } from "../theme";

export function BottomSheet({ visible, onClose, palette, reducedMotion, title, children }: {
  visible: boolean;
  onClose: () => void;
  palette: Palette;
  reducedMotion: boolean;
  title: string;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const [translateY] = useState(() => new Animated.Value(500));
  const [backdrop] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (visible) {
      // Keep the modal mounted while the entrance animation runs.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMounted(true);
      if (reducedMotion) {
        translateY.setValue(0);
        backdrop.setValue(1);
      } else {
        Animated.parallel([
          Animated.timing(translateY, { toValue: 0, duration: motion.standard, useNativeDriver: true }),
          Animated.timing(backdrop, { toValue: 1, duration: motion.standard, useNativeDriver: true }),
        ]).start();
      }
      return;
    }
    if (!mounted) return;
    if (reducedMotion) {
      translateY.setValue(500);
      backdrop.setValue(0);
      setMounted(false);
    } else {
      Animated.parallel([
        Animated.timing(translateY, { toValue: 500, duration: motion.short, useNativeDriver: true }),
        Animated.timing(backdrop, { toValue: 0, duration: motion.short, useNativeDriver: true }),
      ]).start(({ finished }) => { if (finished) setMounted(false); });
    }
  }, [visible, reducedMotion, mounted, translateY, backdrop]);

  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => false,
    onMoveShouldSetPanResponder: (_event, gesture) => gesture.dy > 6,
    onPanResponderMove: (_event, gesture) => translateY.setValue(Math.max(0, gesture.dy)),
    onPanResponderRelease: (_event, gesture) => {
      if (gesture.dy > 100 || gesture.vy > 1) onClose();
      else Animated.timing(translateY, { toValue: 0, duration: reducedMotion ? 0 : motion.short, useNativeDriver: true }).start();
    },
  }), [onClose, reducedMotion, translateY]);

  if (!mounted) return null;
  return (
    <Modal visible={mounted} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={{ flex: 1, justifyContent: "flex-end" }}>
        <Animated.View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, backgroundColor: palette.overlay, opacity: backdrop }} />
        <Pressable accessibilityRole="button" accessibilityLabel="Dismiss sheet" onPress={onClose} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
        <Animated.View style={{ maxHeight: "88%", backgroundColor: palette.surface, borderTopLeftRadius: radii.composer, borderTopRightRadius: radii.composer, paddingBottom: Math.max(insets.bottom, spacing.lg), transform: [{ translateY }], borderWidth: 1, borderColor: palette.border }}>
          <View {...panResponder.panHandlers} style={{ alignItems: "center", paddingTop: spacing.md, paddingBottom: spacing.sm }}>
            <View style={{ width: 36, height: 4, borderRadius: radii.pill, backgroundColor: palette.border }} />
          </View>
          <View style={{ paddingHorizontal: spacing.xl, paddingBottom: spacing.md, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ color: palette.text, fontFamily: fontFamilies.ui, fontSize: 18, fontWeight: "600" }}>{title}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close sheet" onPress={onClose} style={{ minWidth: touchTarget, minHeight: touchTarget, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: palette.textSecondary, fontSize: 20 }}>×</Text>
            </Pressable>
          </View>
          {children}
        </Animated.View>
      </View>
    </Modal>
  );
}
