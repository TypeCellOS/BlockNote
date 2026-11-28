import { describe, expect } from "vite-plus/test";

import { markdownToolkit } from "./markdownToolkit.js";

describe("markdownToolkit", () => {
  it("has instructions that name each tool of the set", () => {
    for (const toolName of Object.keys(markdownToolkit.tools)) {
      expect(markdownToolkit.instructions).toContain(toolName);
    }
  });
});
