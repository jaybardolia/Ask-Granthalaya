import React from "react";
import { Text, View } from "react-native";
import type { ReadingFont } from "../types";
import { readingFamily } from "../theme";

interface RichTextProps {
  text: string;
  color: string;
  fontSize: number;
  selectable?: boolean;
  style?: object;
  readingFont?: ReadingFont;
}

function scriptRuns(value: string, keyPrefix: string, font: ReadingFont, bold = false): React.ReactNode[] {
  const pieces = value.split(/([\u0900-\u097f]+)/u).filter(Boolean);
  return pieces.map((piece, index) => {
    const devanagari = /[\u0900-\u097f]/u.test(piece);
    return (
      <Text key={`${keyPrefix}-${index}`} style={{ fontFamily: readingFamily(font, devanagari), fontWeight: bold ? "700" : "400" }}>
        {piece}
      </Text>
    );
  });
}

function cleanLine(value: string): string {
  return value
    .replace(/^\s{0,3}#{1,6}\s+/g, "")
    .replace(/^\s*[-*+]\s+/g, "• ")
    .replace(/^\s*\d+\.\s+/g, "• ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)");
}

function renderInline(value: string, keyPrefix: string, font: ReadingFont): React.ReactNode[] {
  return cleanLine(value).split(/(\*\*[^*]+\*\*)/g).filter(Boolean).flatMap((part, index) => {
    const bold = part.startsWith("**") && part.endsWith("**");
    return scriptRuns(bold ? part.slice(2, -2) : part, `${keyPrefix}-${index}`, font, bold);
  });
}

export function RichText({ text, color, fontSize, selectable = false, style, readingFont = "sans" }: RichTextProps) {
  const paragraphs = text.replace(/\r\n/g, "\n").split(/\n{2,}/g);
  return (
    <View>
      {paragraphs.map((paragraph, index) => (
        <Text key={`p-${index}`} selectable={selectable} selectionColor={color} style={[{ color, fontSize, lineHeight: fontSize * 1.65, marginBottom: index === paragraphs.length - 1 ? 0 : fontSize * 0.75 }, style]}>
          {paragraph.split("\n").map((line, lineIndex) => (
            <React.Fragment key={`line-${lineIndex}`}>
              {lineIndex > 0 ? "\n" : null}
              {renderInline(line, `p${index}-l${lineIndex}`, readingFont)}
            </React.Fragment>
          ))}
        </Text>
      ))}
    </View>
  );
}
