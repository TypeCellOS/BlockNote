import { createBlockConfig, createBlockSpec } from "../../schema/index.js";
import { defaultProps, parseDefaultProps } from "../defaultProps.js";
import { parseLinkFigure } from "./helpers/parse/parseLinkFigure.js";
import { parseMediaElement } from "./helpers/parse/parseMediaElement.js";
import { createFileBlockWrapper } from "./helpers/render/createFileBlockWrapper.js";
import { createLinkWithCaption } from "./helpers/toExternalHTML/createLinkWithCaption.js";

export type FileBlockConfig = ReturnType<typeof createFileBlockConfig>;

export const createFileBlockConfig = createBlockConfig(
  () =>
    ({
      type: "file" as const,
      propSchema: {
        backgroundColor: defaultProps.backgroundColor,
        // File name.
        name: {
          default: "" as const,
        },
        // File url.
        url: {
          default: "" as const,
        },
        // File caption.
        caption: {
          default: "" as const,
        },
      },
      content: "none" as const,
    }) as const,
);

export const fileParse = () => (element: HTMLElement) => {
  if (element.tagName === "FIGURE") {
    const linkFigure = parseLinkFigure(element);
    if (linkFigure) {
      const { backgroundColor } = parseDefaultProps(element);
      return { ...linkFigure, backgroundColor };
    }
  }

  const parsed = parseMediaElement(element, "embed");
  if (!parsed) {
    return undefined;
  }

  const { backgroundColor } = parseDefaultProps(element);
  return { url: parsed.url, caption: parsed.caption, backgroundColor };
};

export const createFileBlockSpec = createBlockSpec(createFileBlockConfig, {
  meta: {
    fileBlockAccept: ["*/*"],
  },
  parse: fileParse(),
  render(block, editor) {
    return createFileBlockWrapper(block, editor);
  },
  toExternalHTML(block) {
    // The upload placeholder (no URL) is not in the export.
    if (!block.props.url?.trim()) {
      return null;
    }

    const fileSrcLink = document.createElement("a");
    fileSrcLink.href = block.props.url;
    fileSrcLink.textContent = block.props.name || block.props.url;

    return createLinkWithCaption(fileSrcLink, block.props.caption);
  },
});
