import { describe, expect } from "vite-plus/test";

import { hashText } from "./hash.js";

describe("hashText", () => {
  it("gives the same short hash for the same text", () => {
    expect(hashText("# Title\n\nFirst paragraph.\n")).toBe(
      hashText("# Title\n\nFirst paragraph.\n"),
    );
    expect(hashText("# Title\n\nFirst paragraph.\n")).toMatch(
      /^[0-9a-z]{1,11}$/,
    );
  });

  it("gives a different hash for a different text", () => {
    expect(hashText("# Title\n\nFirst paragraph.\n")).not.toBe(
      hashText("# Title\n\nFirst paragraph\n"),
    );
    expect(hashText("")).not.toBe(hashText(" "));
  });
});
