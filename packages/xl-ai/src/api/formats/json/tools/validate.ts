import {
  BlockNoteEditor,
  PartialBlock,
  isLinkInlineContent,
  isStyledTextInlineContent,
} from "@blocknote/core";
import { Result } from "../../../../streamTool/streamTool.js";

function validateInlineContent(content: any, editor: any): boolean {
  const inlineContentConfig =
    editor.schema.inlineContentSchema[
      content.type as keyof typeof editor.schema.inlineContentSchema
    ];

  if (!inlineContentConfig) {
    return false;
  }

  if (isStyledTextInlineContent(content)) {
    if (!("text" in content)) {
      return false;
    }
  }

  if (isLinkInlineContent(content)) {
    if (!("content" in content) || !("href" in content)) {
      return false;
    }

    return validateInlineContent(content.content, editor);
  }

  // TODO: custom ic content
  return true;
}

export function validateBlockFunction(
  block: any,
  editor: BlockNoteEditor<any, any, any>,
  fallbackType?: string,
): Result<PartialBlock<any, any, any>> {
  const type = block.type || fallbackType;
  const blockConfig =
    editor.schema.blockSchema[type as keyof typeof editor.schema.blockSchema];

  if (!blockConfig) {
    return {
      ok: false,
      error: "block type not found in editor",
    };
  }

  function containsBlockTable(value: unknown): boolean {
    if (!value || typeof value !== "object") {
      return false;
    }
    return (
      ("type" in value && value.type === "blockTable") ||
      ("children" in value &&
        Array.isArray(value.children) &&
        value.children.some(containsBlockTable))
    );
  }

  // An explicit replacement type can differ from the existing update target.
  if (fallbackType === "blockTable" || containsBlockTable(block)) {
    return { ok: false, error: "AI editing is unsupported for block tables" };
  }

  if (blockConfig.content === "none") {
    if (block.content) {
      // no content expected for this block
      return {
        ok: false,
        error: "block content not expected for this block type",
      };
    }
  } else {
    if (!block.content) {
      // return false;
      return {
        ok: true,
        value: block,
      };
    }

    if (!Array.isArray(block.content)) {
      // content expected for this block
      return {
        ok: false,
        error: "block content must be an array",
      };
    }

    if (blockConfig.content === "table" && blockConfig.type !== "blockTable") {
      // no validation for table content (TODO)
      return {
        ok: true,
        value: block,
      };
    }

    if (
      !(block.content as []).every((content: any) => {
        return validateInlineContent(content, editor);
      })
    ) {
      return {
        ok: false,
        error: "block content must be an array of inline content",
      };
    }
  }
  // TODO: validate props
  return {
    ok: true,
    value: block,
  };
}
