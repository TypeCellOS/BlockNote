import { Block, PartialBlock } from "../../../blocks/defaultBlocks.js";
import type { BlockNoteEditor } from "../../../editor/BlockNoteEditor.js";
import {
  BlockSchema,
  InlineContentSchema,
  StyleSchema,
} from "../../../schema/index.js";
import {
  getBlockInfoNearPos,
  getInsertionPos,
  getNodeId,
} from "../../getBlockInfoFromPos.js";
import { acceptedMIMETypes } from "./acceptedMIMETypes.js";

function checkFileExtensionsMatch(
  fileExtension1: string,
  fileExtension2: string,
) {
  if (!fileExtension1.startsWith(".") || !fileExtension2.startsWith(".")) {
    throw new Error(`The strings provided are not valid file extensions.`);
  }

  return fileExtension1 === fileExtension2;
}

function checkMIMETypesMatch(mimeType1: string, mimeType2: string) {
  const types1 = mimeType1.split("/");
  const types2 = mimeType2.split("/");

  if (types1.length !== 2) {
    throw new Error(`The string ${mimeType1} is not a valid MIME type.`);
  }
  if (types2.length !== 2) {
    throw new Error(`The string ${mimeType2} is not a valid MIME type.`);
  }

  if (types1[1] === "*" || types2[1] === "*") {
    return types1[0] === types2[0];
  }
  if (types1[0] === "*" || types2[0] === "*") {
    return types1[1] === types2[1];
  }

  return types1[0] === types2[0] && types1[1] === types2[1];
}

function insertOrUpdateBlock<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(
  editor: BlockNoteEditor<BSchema, I, S>,
  referenceBlock: Block<BSchema, I, S>,
  newBlock: PartialBlock<BSchema, I, S>,
  placement: "before" | "after" = "after",
) {
  let insertedBlockId: string | undefined;

  if (
    Array.isArray(referenceBlock.content) &&
    referenceBlock.content.length === 0
  ) {
    insertedBlockId = editor.updateBlock(referenceBlock, newBlock).id;
  } else {
    insertedBlockId = editor.insertBlocks(
      [newBlock],
      referenceBlock,
      placement,
    )[0].id;
  }

  return insertedBlockId;
}

export async function handleFileInsertion<
  BSchema extends BlockSchema,
  I extends InlineContentSchema,
  S extends StyleSchema,
>(event: DragEvent | ClipboardEvent, editor: BlockNoteEditor<BSchema, I, S>) {
  if (!editor.uploadFile) {
    // eslint-disable-next-line no-console
    console.warn(
      "Attempted ot insert file, but uploadFile is not set in the BlockNote editor options",
    );
    return;
  }

  const dataTransfer =
    "dataTransfer" in event ? event.dataTransfer : event.clipboardData;
  if (dataTransfer === null) {
    return;
  }

  let format: (typeof acceptedMIMETypes)[number] | null = null;
  for (const mimeType of acceptedMIMETypes) {
    if (dataTransfer.types.includes(mimeType)) {
      format = mimeType;
      break;
    }
  }
  if (format !== "Files") {
    return;
  }

  const items = dataTransfer.items;
  if (!items) {
    return;
  }

  event.preventDefault();

  // Capture files before awaiting uploads, while event data is still available.
  const files = Array.from(items, (item) => ({
    file: item.getAsFile(),
    type: item.type,
  }));

  let previousBlockId: string | undefined;

  for (const { file, type } of files) {
    // Gets file block corresponding to MIME type.
    let fileBlockType = "file";
    for (const blockSpec of Object.values(editor.schema.blockSpecs)) {
      for (const mimeType of blockSpec.implementation.meta.fileBlockAccept ||
        []) {
        const isFileExtension = mimeType.startsWith(".");
        if (file) {
          if (
            (!isFileExtension &&
              file.type &&
              checkMIMETypesMatch(type, mimeType)) ||
            (isFileExtension &&
              checkFileExtensionsMatch(
                "." + file.name.split(".").pop(),
                mimeType,
              ))
          ) {
            fileBlockType = blockSpec.config.type;
            break;
          }
        }
      }
    }

    if (file) {
      const fileBlock = {
        type: fileBlockType,
        props: {
          name: file.name,
        },
      } as PartialBlock<BSchema, I, S>;

      let insertedBlockId: string | undefined = undefined;

      const previousBlock = previousBlockId
        ? editor.getBlock(previousBlockId)
        : undefined;
      if (previousBlock) {
        // Resolve the event's insertion point only for the first file. Reusing
        // it for every file reverses insertions after a nonempty block.
        insertedBlockId = editor.insertBlocks(
          [fileBlock],
          previousBlock,
          "after",
        )[0].id;
      } else if (event.type === "paste") {
        const currentBlock = editor.getTextCursorPosition().block;
        insertedBlockId = insertOrUpdateBlock(editor, currentBlock, fileBlock);
      } else if (event.type === "drop") {
        const coords = {
          left: (event as DragEvent).clientX,
          top: (event as DragEvent).clientY,
        };

        const pos = editor.prosemirrorView.posAtCoords(coords);

        if (!pos) {
          return;
        }

        insertedBlockId = editor.transact((tr) => {
          const blockInfo = getBlockInfoNearPos(tr, pos.pos);
          const id = getNodeId(blockInfo.block.node, tr.doc);
          // TODO technically data-id will always be the non-rewritten id, so there might be multiple in the document.
          // getNodeId might find the wrong one (aka point to a deleted node when it should be a non-deleted on)
          // This is acceptable right now, given that we don't expect edits on the document content
          const blockElement = editor.domElement?.querySelector(
            `[data-id="${id}"]`,
          );

          const blockRect = blockElement?.getBoundingClientRect();

          const existingBlock = editor.getBlock(id);
          if (!existingBlock) {
            return;
          }

          // Between two columns, or below the last block of one, the nearest
          // block is the column itself, which can't have a file beside it. The
          // file goes inside instead, next to the column's first or last block.
          if (
            !blockInfo.hasContent &&
            !getInsertionPos(
              tr.doc,
              blockInfo,
              "after",
              tr.doc.type.schema.nodes["blockContainer"],
            )
          ) {
            const atStart = pos.pos <= blockInfo.children.childrenStart;
            const child = existingBlock.children.at(atStart ? 0 : -1);
            if (child) {
              return insertOrUpdateBlock(
                editor,
                child,
                fileBlock,
                atStart ? "before" : "after",
              );
            }
          }

          // Drops within the block that resolve to its text end belong after
          // it. Outside the block, keep the midpoint rule for gaps.
          const atContentEnd =
            blockInfo.contentKind === "inline" &&
            pos.pos === blockInfo.contentEnd &&
            blockRect &&
            coords.top >= blockRect.top &&
            coords.top <= blockRect.bottom;

          return insertOrUpdateBlock(
            editor,
            existingBlock,
            fileBlock,
            !atContentEnd &&
              blockRect &&
              (blockRect.top + blockRect.bottom) / 2 > coords.top
              ? "before"
              : "after",
          );
        });
      } else {
        return;
      }

      if (!insertedBlockId) {
        return;
      }

      previousBlockId = insertedBlockId;

      const updateData = await editor
        .uploadFile(file, insertedBlockId)
        .catch(() => undefined);

      // Skip the block update after failure or deletion, but process remaining files.
      if (updateData === undefined || !editor.getBlock(insertedBlockId)) {
        continue;
      }

      const updatedFileBlock =
        typeof updateData === "string"
          ? ({
              props: {
                url: updateData,
              },
            } as PartialBlock<BSchema, I, S>)
          : { ...updateData };

      editor.updateBlock(insertedBlockId, updatedFileBlock);
    }
  }
}
