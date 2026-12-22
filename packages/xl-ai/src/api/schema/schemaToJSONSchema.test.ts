import { BlockNoteSchema } from "@blocknote/core";
import { blockTable } from "@blocknote/core/blocks/block-table";
import { expect, it } from "vite-plus/test";
import { blockNoteSchemaToJSONSchema } from "./schemaToJSONSchema.js";

it("creates json schema", () => {
  const schema = BlockNoteSchema.create();
  const jsonSchema = blockNoteSchemaToJSONSchema(schema);
  expect(jsonSchema).toMatchSnapshot();
  expect(
    blockNoteSchemaToJSONSchema(schema.extend({ blockSpecs: { blockTable } })),
  ).toEqual(jsonSchema);
});
