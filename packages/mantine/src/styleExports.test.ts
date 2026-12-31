import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { describe, expect, it } from "vite-plus/test";

const require = createRequire(import.meta.url);

describe("@blocknote/mantine stylesheet exports", () => {
  it.each([
    "@blocknote/mantine/style.css",
    "@blocknote/mantine/blocknoteStyles.css",
    "@blocknote/mantine/mantineStyles.css",
  ])("resolves %s to an existing stylesheet", (specifier) => {
    const resolved = require.resolve(specifier);
    expect(existsSync(resolved)).toBe(true);
  });
});
