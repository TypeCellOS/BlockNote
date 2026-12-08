import type { DefaultProps, ExporterOptions } from "@blocknote/core";

const docxAlignments = {
  center: "center",
  right: "right",
  justify: "distribute",
  left: undefined,
} as const satisfies Record<DefaultProps["textAlignment"], string | undefined>;

export function docxAlignment(alignment?: DefaultProps["textAlignment"]) {
  return docxAlignments[alignment ?? "left"];
}

export function docxPaletteColor(
  colors: ExporterOptions["colors"],
  name: string,
  kind: "background" | "text",
) {
  const color = colors[name]?.[kind];
  return color ? color.slice(1) : undefined;
}
