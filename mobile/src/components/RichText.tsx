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

function scriptRuns(
  value: string,
  keyPrefix: string,
  font: ReadingFont,
  bold = false,
  italic = false
): React.ReactNode[] {
  const pieces = value.split(/([\u0900-\u097f]+)/u).filter(Boolean);
  return pieces.map((piece, index) => {
    const devanagari = /[\u0900-\u097f]/u.test(piece);
    return (
      <Text
        key={`${keyPrefix}-${index}`}
        style={{
          fontFamily: readingFamily(font, devanagari, bold, italic),
        }}
      >
        {piece}
      </Text>
    );
  });
}

function cleanInlineText(value: string): string {
  return value
    .replace(/\[Source\s*\d*[^\]]*\]/gi, "")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, "$1 ($2)");
}

function renderInline(
  value: string,
  keyPrefix: string,
  font: ReadingFont,
  forceBold = false,
  forceItalic = false
): React.ReactNode[] {
  const cleaned = cleanInlineText(value);
  const tokens = cleaned.split(/(\*\*\*[^*]+\*\*\*|\*\*[^*]+\*\*|\*[^*\n]+\*)/g).filter(Boolean);
  return tokens.flatMap((part, index) => {
    if (part.startsWith("***") && part.endsWith("***") && part.length > 6) {
      return scriptRuns(part.slice(3, -3), `${keyPrefix}-${index}`, font, true, true);
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return scriptRuns(part.slice(2, -2), `${keyPrefix}-${index}`, font, true, forceItalic);
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return scriptRuns(part.slice(1, -1), `${keyPrefix}-${index}`, font, forceBold, true);
    }
    return scriptRuns(part.replace(/\*/g, ""), `${keyPrefix}-${index}`, font, forceBold, forceItalic);
  });
}

export function RichText({ text, color, fontSize, selectable = false, style, readingFont = "sans" }: RichTextProps) {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingSize = level === 1 ? fontSize * 1.2 : level === 2 ? fontSize * 1.15 : fontSize * 1.08;
      blocks.push(
        <Text
          key={`h-${i}`}
          selectable={selectable}
          selectionColor={color}
          style={[
            {
              color,
              fontSize: headingSize,
              lineHeight: headingSize * 1.4,
              marginTop: blocks.length === 0 ? 0 : fontSize * 0.65,
              marginBottom: fontSize * 0.3,
            },
            style,
          ]}
        >
          {renderInline(headingMatch[2], `h-${i}`, readingFont, true, false)}
        </Text>
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <View
          key={`q-${i}`}
          style={{
            borderLeftWidth: 3,
            borderLeftColor: color,
            paddingLeft: fontSize * 0.75,
            marginVertical: fontSize * 0.35,
            opacity: 0.88,
          }}
        >
          <Text
            selectable={selectable}
            selectionColor={color}
            style={[{ color, fontSize: fontSize * 0.96, lineHeight: fontSize * 1.6 }, style]}
          >
            {quoteLines.map((ql, qIdx) => (
              <React.Fragment key={`ql-${qIdx}`}>
                {qIdx > 0 ? "\n" : null}
                {renderInline(ql, `q-${i}-${qIdx}`, readingFont, false, true)}
              </React.Fragment>
            ))}
          </Text>
        </View>
      );
      continue;
    }

    const bulletMatch = line.match(/^\s*[-*+]\s+(.+)$/);
    const numMatch = line.match(/^\s*(\d+\.)\s+(.+)$/);
    if (bulletMatch || numMatch) {
      const marker = bulletMatch ? "•" : numMatch![1];
      const itemText = bulletMatch ? bulletMatch[1] : numMatch![2];
      const indent = Math.min(Math.floor((line.match(/^(\s*)/)?.[1].length ?? 0) / 2), 2);
      blocks.push(
        <View key={`li-${i}`} style={{ flexDirection: "row", alignItems: "flex-start", marginBottom: fontSize * 0.35, paddingLeft: fontSize * 0.25 + indent * fontSize * 0.9 }}>
          <Text style={[{ color, fontSize, lineHeight: fontSize * 1.65, width: bulletMatch ? fontSize * 0.9 : fontSize * 1.5, fontFamily: readingFamily(readingFont, false, true, false) }, style]}>
            {marker}
          </Text>
          <Text selectable={selectable} selectionColor={color} style={[{ flex: 1, color, fontSize, lineHeight: fontSize * 1.65 }, style]}>
            {renderInline(itemText, `li-${i}`, readingFont)}
          </Text>
        </View>
      );
      i += 1;
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith(">") &&
      !/^\s*[-*+]\s+/.test(lines[i]) &&
      !/^\s*\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <Text
        key={`p-${i}`}
        selectable={selectable}
        selectionColor={color}
        style={[{ color, fontSize, lineHeight: fontSize * 1.65, marginBottom: fontSize * 0.65 }, style]}
      >
        {paraLines.map((pl, pIdx) => (
          <React.Fragment key={`pl-${pIdx}`}>
            {pIdx > 0 ? "\n" : null}
            {renderInline(pl, `p-${i}-${pIdx}`, readingFont)}
          </React.Fragment>
        ))}
      </Text>
    );
  }

  return <View>{blocks}</View>;
}
