"use client";

import React, { type ReactNode } from "react";

type FormatMarker = "*" | "_" | "~" | "!" | "`";

function closingMarker(source: string, marker: FormatMarker, from: number): number {
  let index = source.indexOf(marker, from);
  while (index !== -1) {
    if (source[index - 1] !== "\\") {
      const value = source.slice(from, index);
      if (value.length > 0 && !/^\\s|\\s$/.test(value)) return index;
    }
    index = source.indexOf(marker, index + marker.length);
  }
  return -1;
}

/** Renders WhatsApp-style inline markers without interpreting HTML from users. */
export function renderCommunityMessage(source: string): ReactNode[] {
  let key = 0;

  function parse(value: string, uppercase = false): ReactNode[] {
    const output: ReactNode[] = [];
    let plain = "";

    const flush = () => {
      if (!plain) return;
      output.push(uppercase ? plain.toLocaleUpperCase("es") : plain);
      plain = "";
    };

    for (let index = 0; index < value.length;) {
      const char = value[index] as FormatMarker;

      if (char === "\\" && index + 1 < value.length && "*_~!`\\".includes(value[index + 1])) {
        plain += value[index + 1];
        index += 2;
        continue;
      }

      if (char === "`") {
        const end = value.indexOf("`", index + 1);
        if (end > index + 1) {
          flush();
          const code = value.slice(index + 1, end);
          output.push(<code key={key++} className="community-inline-code">{uppercase ? code.toLocaleUpperCase("es") : code}</code>);
          index = end + 1;
          continue;
        }
      }

      if (char === "*" || char === "_" || char === "~" || char === "!") {
        const end = closingMarker(value, char, index + 1);
        if (end > index + 1) {
          flush();
          const inner = value.slice(index + 1, end);
          const children = parse(inner, uppercase || char === "!");
          const node = char === "*"
            ? <strong key={key++}>{children}</strong>
            : char === "_"
              ? <em key={key++}>{children}</em>
              : char === "~"
                ? <s key={key++}>{children}</s>
                : <span key={key++}>{children}</span>;
          output.push(node);
          index = end + 1;
          continue;
        }
      }

      plain += value[index];
      index += 1;
    }

    flush();
    return output;
  }

  return parse(source);
}
