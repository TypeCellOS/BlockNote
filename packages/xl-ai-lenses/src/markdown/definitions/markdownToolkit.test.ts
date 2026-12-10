import { describe, expect } from "vite-plus/test";

import { markdownToolkitDefinition } from "./markdownToolkit.js";

describe("markdownToolkitDefinition", () => {
  it("has instructions that name each tool of the set", () => {
    for (const toolName of Object.keys(markdownToolkitDefinition.tools)) {
      expect(markdownToolkitDefinition.instructions).toContain(toolName);
    }
  });
});
