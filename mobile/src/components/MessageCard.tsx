import React, { useEffect, useState } from "react";
import { Animated, Share, Text, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import * as Clipboard from "expo-clipboard";
import type { Palette } from "../theme";
import { fontFamilies, motion, radii, spacing } from "../theme";
import type { ChatMessage, ReadingFont } from "../types";
import { IconButton } from "./IconButton";
import { RichText } from "./RichText";
import { SourceList } from "./SourceList";

export function MessageCard({ message, palette, answerSize, readingFont, reducedMotion, animate = false, question, isSaved, onSave, onRetry }: {
  message: ChatMessage;
  palette: Palette;
  answerSize: number;
  readingFont: ReadingFont;
  reducedMotion: boolean;
  animate?: boolean;
  question: string;
  isSaved: boolean;
  onSave: (message: ChatMessage, question: string) => void;
  onRetry?: (question: string) => void;
}) {
  const [opacity] = useState(() => new Animated.Value(animate && !reducedMotion ? 0 : 1));
  const [rise] = useState(() => new Animated.Value(animate && !reducedMotion ? 5 : 0));
  const isUser = message.role === "user";
  const isNotice = message.kind === "notice";

  useEffect(() => {
    if (animate && !reducedMotion) Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: motion.standard, useNativeDriver: true }),
      Animated.timing(rise, { toValue: 0, duration: motion.standard, useNativeDriver: true }),
    ]).start();
  }, [animate, reducedMotion, opacity, rise]);

  const [copied, setCopied] = useState(false);
  const copyAnswer = () => {
    void Clipboard.setStringAsync(message.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };
  const share = () => Share.share({ message: `${message.content}${message.sources?.length ? `\n\nSource: ${message.sources.map((source) => source.book_title).join(", ")}` : ""}` });
  const cardStyle = isUser
    ? { alignSelf: "flex-end" as const, maxWidth: "85%" as const, backgroundColor: palette.surfaceMuted, borderRadius: radii.card, paddingHorizontal: spacing.lg, paddingVertical: spacing.md }
    : isNotice
      ? { alignSelf: "flex-start" as const, maxWidth: "94%" as const, backgroundColor: palette.surfaceMuted, borderRadius: radii.card, paddingHorizontal: spacing.md, paddingVertical: spacing.sm, flexDirection: "row" as const, alignItems: "center" as const, gap: spacing.sm }
      : { alignSelf: "center" as const, width: "100%" as const, maxWidth: 760, paddingVertical: spacing.xs };

  return (
    <Animated.View style={[cardStyle, { marginBottom: isUser ? spacing.md : spacing.lg, opacity, transform: [{ translateY: rise }] }]}>
      {isNotice && <Feather name="info" size={15} color={palette.textSecondary} />}
      <View style={isNotice ? { flex: 1 } : undefined}>
        <RichText text={message.content} color={palette.text} fontSize={isUser ? answerSize * 0.92 : answerSize} selectable readingFont={readingFont} />
        {!isUser && !isNotice && (
          <>
            <SourceList sources={message.sources ?? []} palette={palette} fontSize={answerSize} readingFont={readingFont} reducedMotion={reducedMotion} />
            <View style={{ flexDirection: "row", alignItems: "center", marginTop: spacing.xs, marginLeft: -spacing.sm }}>
              <IconButton icon={copied ? "check" : "copy"} label="Copy answer" palette={palette} color={copied ? palette.accent : undefined} onPress={copyAnswer} />
              <IconButton icon="share-2" label="Share answer" palette={palette} onPress={() => void share()} />
              <IconButton icon="bookmark" label={isSaved ? "Remove saved answer" : "Save answer"} palette={palette} color={isSaved ? palette.accent : undefined} onPress={() => onSave(message, question)} />
            </View>
          </>
        )}
        {message.retryQuestion && onRetry && <Text onPress={() => onRetry(message.retryQuestion ?? "")} accessibilityRole="button" accessibilityLabel="Retry request" style={{ color: palette.accent, fontFamily: fontFamilies.ui, fontSize: 13, paddingVertical: spacing.sm }}>Retry</Text>}
      </View>
    </Animated.View>
  );
}
