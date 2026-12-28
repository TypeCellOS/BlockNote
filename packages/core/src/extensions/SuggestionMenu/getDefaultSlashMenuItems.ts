import { Block, PartialBlock } from "../../blocks/defaultBlocks.js";
import { editorHasBlockWithType } from "../../blocks/defaultBlockTypeGuards.js";
import {
  type DefaultBlockTypeItem,
  getDefaultBlockTypeItems,
} from "../../blocks/defaultBlockTypeItems.js";
import type { BlockNoteEditor } from "../../editor/BlockNoteEditor.js";
import {
  BlockSchema,
  InlineContentSchema,
  StyleSchema,
  isStyledTextInlineContent,
} from "../../schema/index.js";
import { formatKeyboardShortcut } from "../../util/browser.js";
import { FilePanelExtension } from "../FilePanel/FilePanel.js";
import { FormattingToolbarExtension } from "../FormattingToolbar/FormattingToolbar.js";
import { DefaultSuggestionItem } from "./DefaultSuggestionItem.js";
import { SuggestionMenu } from "./SuggestionMenu.js";

// Sets the editor's text cursor position to the start of the next content
// editable block, so either a block with inline content or a table. A layout
// block (e.g. a column list) is entered, since its editable content is in its
// children. If no such block follows in the same container, an empty paragraph
// is inserted right after the current block and the cursor is moved to it.
function setSelectionToNextContentEditableBlock<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(editor: BlockNoteEditor<BSchema, I, S>) {
  let block: Block<BSchema, I, S> = editor.getTextCursorPosition().block;

  while (editor.schema.blockSchema[block.type].content === "none") {
    const nextBlock = editor.getTextCursorPosition().nextBlock;

    if (nextBlock === undefined) {
      // Inserted after the current block rather than at the end of the
      // document, so the cursor stays in the container it was in.
      const newBlock = editor.insertBlocks(
        [{ type: "paragraph" }],
        block,
        "after",
      )[0];
      editor.setTextCursorPosition(newBlock, "end");
      return;
    }

    // Setting the cursor on a layout block lands it in the block's first
    // child, so the block to judge is read back from the cursor rather than
    // assumed to be `nextBlock`.
    editor.setTextCursorPosition(nextBlock, "start");
    block = editor.getTextCursorPosition().block;
  }
}

// Updates an empty/slash-only block, or converts an inline-content block when
// choosing another inline type at the start of the block, instead of inserting
// below. If the new block doesn't contain editable content, the cursor is moved
// to the next block that does.
export function insertOrUpdateBlockForSlashMenu<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  editor: BlockNoteEditor<BSchema, I, S>,
  block: PartialBlock<BSchema, I, S>,
): Block<BSchema, I, S> {
  const currentBlock = editor.getTextCursorPosition().block;

  if (currentBlock.content === undefined) {
    throw new Error("Slash Menu open in a block that doesn't contain content.");
  }

  let newBlock: Block<BSchema, I, S>;

  const selection = editor.transact((tr) => tr.selection);
  // The menu has already removed the slash/query. With a collapsed cursor,
  // choosing an inline block type at the start converts the current block.
  // At other positions, insert a new block below without changing existing text.
  // Only convert between inline-content types when no replacement content was
  // supplied, so the existing text is preserved; other items insert below.
  const convertsExistingText =
    selection.empty &&
    selection.$from.parentOffset === 0 &&
    editor.schema.blockSchema[currentBlock.type].content === "inline" &&
    block.type !== undefined &&
    editor.schema.blockSchema[block.type].content === "inline" &&
    block.content === undefined;

  if (
    convertsExistingText ||
    (Array.isArray(currentBlock.content) &&
      ((currentBlock.content.length === 1 &&
        isStyledTextInlineContent(currentBlock.content[0]) &&
        currentBlock.content[0].type === "text" &&
        currentBlock.content[0].text === "/") ||
        currentBlock.content.length === 0))
  ) {
    newBlock = editor.updateBlock(currentBlock, block);
    // Preserve the mapped caret for same-content-type updates. A structural
    // change (e.g. inline text to a table or columns) can map it outside the
    // updated block, so explicitly enter the new block in that case.
    if (
      editor.schema.blockSchema[currentBlock.type].content !==
      editor.schema.blockSchema[newBlock.type].content
    ) {
      editor.setTextCursorPosition(newBlock);
    }
  } else {
    newBlock = editor.insertBlocks([block], currentBlock, "after")[0];
    editor.setTextCursorPosition(editor.getTextCursorPosition().nextBlock!);
  }

  setSelectionToNextContentEditableBlock(editor);

  return newBlock;
}

export function getDefaultSlashMenuItems<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(editor: BlockNoteEditor<BSchema, I, S>) {
  const items: DefaultSuggestionItem[] = [];

  // The block types come from `getDefaultBlockTypeItems`, which the block
  // type select also uses. The slash menu places them in its own order.
  const blockTypes = new Map(
    getDefaultBlockTypeItems(editor).map((item) => [item.key, item]),
  );
  function pushBlockType(key: DefaultBlockTypeItem["key"], badge?: string) {
    const blockType = blockTypes.get(key);
    if (!blockType) {
      return;
    }
    items.push({
      onItemClick: () => {
        // The schema supports the block type (see `getDefaultBlockTypeItems`).
        insertOrUpdateBlockForSlashMenu(editor, {
          type: blockType.type,
          props: blockType.props,
        } as PartialBlock<BSchema, I, S>);
      },
      badge,
      key,
      ...editor.dictionary.slash_menu[key],
    });
  }

  pushBlockType("heading", formatKeyboardShortcut("Mod-Alt-1"));
  pushBlockType("heading_2", formatKeyboardShortcut("Mod-Alt-2"));
  pushBlockType("heading_3", formatKeyboardShortcut("Mod-Alt-3"));
  pushBlockType("quote");
  pushBlockType("toggle_list", formatKeyboardShortcut("Mod-Shift-6"));
  pushBlockType("numbered_list", formatKeyboardShortcut("Mod-Shift-7"));
  pushBlockType("bullet_list", formatKeyboardShortcut("Mod-Shift-8"));
  pushBlockType("check_list", formatKeyboardShortcut("Mod-Shift-9"));
  pushBlockType("paragraph", formatKeyboardShortcut("Mod-Alt-0"));

  if (editorHasBlockWithType(editor, "codeBlock")) {
    items.push({
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, {
          type: "codeBlock",
        });
      },
      badge: formatKeyboardShortcut("Mod-Alt-c"),
      key: "code_block",
      ...editor.dictionary.slash_menu.code_block,
    });
  }

  if (editorHasBlockWithType(editor, "divider")) {
    items.push({
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, { type: "divider" });
      },
      key: "divider",
      ...editor.dictionary.slash_menu.divider,
    });
  }

  if (editorHasBlockWithType(editor, "table")) {
    items.push({
      onItemClick: () => {
        insertOrUpdateBlockForSlashMenu(editor, {
          type: "table",
          content: {
            type: "tableContent",
            rows: [
              {
                cells: ["", "", ""],
              },
              {
                cells: ["", "", ""],
              },
            ],
          } as any,
        });
      },
      badge: undefined,
      key: "table",
      ...editor.dictionary.slash_menu.table,
    });
  }

  if (editorHasBlockWithType(editor, "image", { url: "string" })) {
    items.push({
      onItemClick: () => {
        const insertedBlock = insertOrUpdateBlockForSlashMenu(editor, {
          type: "image",
        });

        // Immediately open the file toolbar
        editor.getExtension(FilePanelExtension)?.showMenu(insertedBlock.id);
        // Immediately hide the formatting toolbar. This is only necessary for
        // when the `trailingBlock` editor option is set to `false` and the
        // inserted block is at the end of the document. Otherwise, the
        // selection moves to the next block with inline content.
        editor.getExtension(FormattingToolbarExtension)?.store.setState(false);
      },
      key: "image",
      ...editor.dictionary.slash_menu.image,
    });
  }

  if (editorHasBlockWithType(editor, "video", { url: "string" })) {
    items.push({
      onItemClick: () => {
        const insertedBlock = insertOrUpdateBlockForSlashMenu(editor, {
          type: "video",
        });

        // Immediately open the file toolbar
        editor.getExtension(FilePanelExtension)?.showMenu(insertedBlock.id);
        // Immediately hide the formatting toolbar. This is only necessary for
        // when the `trailingBlock` editor option is set to `false` and the
        // inserted block is at the end of the document. Otherwise, the
        // selection moves to the next block with inline content.
        editor.getExtension(FormattingToolbarExtension)?.store.setState(false);
      },
      key: "video",
      ...editor.dictionary.slash_menu.video,
    });
  }

  if (editorHasBlockWithType(editor, "audio", { url: "string" })) {
    items.push({
      onItemClick: () => {
        const insertedBlock = insertOrUpdateBlockForSlashMenu(editor, {
          type: "audio",
        });

        // Immediately open the file toolbar
        editor.getExtension(FilePanelExtension)?.showMenu(insertedBlock.id);
        // Immediately hide the formatting toolbar. This is only necessary for
        // when the `trailingBlock` editor option is set to `false` and the
        // inserted block is at the end of the document. Otherwise, the
        // selection moves to the next block with inline content.
        editor.getExtension(FormattingToolbarExtension)?.store.setState(false);
      },
      key: "audio",
      ...editor.dictionary.slash_menu.audio,
    });
  }

  if (editorHasBlockWithType(editor, "file", { url: "string" })) {
    items.push({
      onItemClick: () => {
        const insertedBlock = insertOrUpdateBlockForSlashMenu(editor, {
          type: "file",
        });

        // Immediately open the file toolbar
        editor.getExtension(FilePanelExtension)?.showMenu(insertedBlock.id);
        // Immediately hide the formatting toolbar. This is only necessary for
        // when the `trailingBlock` editor option is set to `false` and the
        // inserted block is at the end of the document. Otherwise, the
        // selection moves to the next block with inline content.
        editor.getExtension(FormattingToolbarExtension)?.store.setState(false);
      },
      key: "file",
      ...editor.dictionary.slash_menu.file,
    });
  }

  pushBlockType("toggle_heading");
  pushBlockType("toggle_heading_2");
  pushBlockType("toggle_heading_3");
  pushBlockType("heading_4", formatKeyboardShortcut("Mod-Alt-4"));
  pushBlockType("heading_5", formatKeyboardShortcut("Mod-Alt-5"));
  pushBlockType("heading_6", formatKeyboardShortcut("Mod-Alt-6"));

  items.push({
    onItemClick: () => {
      editor.getExtension(SuggestionMenu)?.openSuggestionMenu(":", {
        deleteTriggerCharacter: true,
        ignoreQueryLength: true,
      });
    },
    key: "emoji",
    ...editor.dictionary.slash_menu.emoji,
  });

  return items;
}

export function filterSuggestionItems<
  T extends { title: string; aliases?: readonly string[] },
>(items: T[], query: string) {
  return items.filter(
    ({ title, aliases }) =>
      title.toLowerCase().includes(query.toLowerCase()) ||
      (aliases &&
        aliases.filter((alias) =>
          alias.toLowerCase().includes(query.toLowerCase()),
        ).length !== 0),
  );
}
