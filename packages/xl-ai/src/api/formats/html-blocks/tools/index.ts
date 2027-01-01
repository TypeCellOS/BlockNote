import { PartialBlock } from "@blocknote/core";
import {
  AddBlocksToolCall,
  createAddBlocksTool,
} from "../../base-tools/createAddBlocksTool.js";
import {
  createUpdateBlockTool,
  UpdateBlockToolCall,
} from "../../base-tools/createUpdateBlockTool.js";
import { deleteBlockTool } from "../../base-tools/delete.js";
import { getPartialHTML } from "./getPartialHTML.js";
import { createHTMLRebaseTool } from "./rebaseTool.js";
import { validateBlockFunction } from "./validate.js";

export const tools = {
  add: createAddBlocksTool<string>({
    description: "Insert new blocks",
    schema: {
      block: {
        type: "string",
        description: "html of block (MUST be a single, VALID HTML element)",
      },
    },
    validateBlock: validateBlockFunction,
    rebaseTool: createHTMLRebaseTool,
    toJSONToolCall: (editor, chunk) => {
      const initialMockID = (window as any).__TEST_OPTIONS?.mockID;

      const blocks = chunk.operation.blocks.flatMap((html) => {
        const parsedHtml = chunk.isPossiblyPartial
          ? getPartialHTML(html)
          : html;
        if (!parsedHtml) {
          return [];
        }
        return editor.tryParseHTMLToBlocks(parsedHtml).map((block) => {
          delete (block as any).id;
          return block;
        });
      });

      // hacky
      if ((window as any).__TEST_OPTIONS) {
        (window as Window & { __TEST_OPTIONS?: any }).__TEST_OPTIONS.mockID =
          initialMockID;
      }

      if (blocks.length === 0) {
        return undefined;
      }

      return {
        ...chunk.operation,
        blocks,
      } satisfies AddBlocksToolCall<PartialBlock<any, any, any>>;
    },
  }),
  update: createUpdateBlockTool<string>({
    description: "Update a block",
    schema: {
      block: {
        type: "string",
        description: "html of block (MUST be a single HTML element)",
      },
    },
    validateBlock: validateBlockFunction,
    rebaseTool: createHTMLRebaseTool,
    toJSONToolCall: (editor, chunk) => {
      const html = chunk.isPossiblyPartial
        ? getPartialHTML(chunk.operation.block)
        : chunk.operation.block;

      if (!html) {
        return undefined;
      }

      const block = editor.tryParseHTMLToBlocks(html)[0];

      // hacky
      if ((window as any).__TEST_OPTIONS) {
        (window as Window & { __TEST_OPTIONS?: any }).__TEST_OPTIONS.mockID =
          undefined;
      }

      if (!block) {
        return undefined;
      }

      const { id: _id, ...blockWithoutId } = block;

      return {
        ...chunk.operation,
        block: blockWithoutId,
      } satisfies UpdateBlockToolCall<PartialBlock<any, any, any>>;
    },
  }),
  delete: deleteBlockTool,
};
