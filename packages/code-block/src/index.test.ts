import { describe, expect, it } from "vite-plus/test";
import { codeBlockOptions, syntaxHighlighter } from "./index.js";

describe("codeBlock", () => {
  it("should exist", () => {
    expect(codeBlockOptions).toBeDefined();
  });
  it("should have defaultLanguage", () => {
    expect(codeBlockOptions.defaultLanguage).toBeDefined();
  });
  it("lists bundled languages alphabetically by display name", () => {
    const names = Object.values(codeBlockOptions.supportedLanguages).map(
      ({ name }) => name,
    );
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en")));
  });
  it("should not configure a highlighter (that's now the syntaxHighlighter extension)", () => {
    expect("createHighlighter" in codeBlockOptions).toBe(false);
  });
  it("should export a pre-configured syntaxHighlighter extension", () => {
    expect(syntaxHighlighter).toBeDefined();
  });
});
