import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vite-plus/test";

const require = createRequire(import.meta.url);
const coreDir = resolve(__dirname, "../..");
const tscBin = join(
  dirname(require.resolve("typescript/package.json")),
  "bin/tsc",
);

describe("exactOptionalPropertyTypes compatibility", () => {
  it(
    "allows default specs and createHeadingBlockSpec in BlockNoteSchema.create()",
    { timeout: 60_000 },
    () => {
      const tempDir = mkdtempSync(join(tmpdir(), "blocknote-eopt-"));
      try {
        const typesDir = join(tempDir, "types");
        const emit = spawnSync(
          process.execPath,
          [
            tscBin,
            "-p",
            join(coreDir, "tsconfig.json"),
            "--declarationDir",
            typesDir,
            "--tsBuildInfoFile",
            join(tempDir, "core.tsbuildinfo"),
          ],
          { encoding: "utf8" },
        );
        expect(emit.status, emit.stdout + emit.stderr).toBe(0);

        const consumerTsconfig = join(tempDir, "tsconfig.json");
        writeFileSync(
          consumerTsconfig,
          JSON.stringify({
            compilerOptions: {
              strict: true,
              exactOptionalPropertyTypes: true,
              skipLibCheck: true,
              module: "esnext",
              moduleResolution: "bundler",
              target: "es2022",
              noEmit: true,
              types: [],
              paths: {
                "@blocknote/core": [join(typesDir, "src/index.d.ts")],
              },
            },
            files: ["index.ts"],
          }),
        );

        writeFileSync(
          join(tempDir, "index.ts"),
          [
            `import {`,
            `  BlockNoteSchema,`,
            `  createHeadingBlockSpec,`,
            `  defaultBlockSpecs,`,
            `  defaultInlineContentSpecs,`,
            `  defaultStyleSpecs,`,
            `} from "@blocknote/core";`,
            ``,
            `export const defaultSchema = BlockNoteSchema.create({`,
            `  blockSpecs: defaultBlockSpecs,`,
            `  inlineContentSpecs: defaultInlineContentSpecs,`,
            `  styleSpecs: defaultStyleSpecs,`,
            `});`,
            ``,
            `export const customHeadingSchema = BlockNoteSchema.create({`,
            `  blockSpecs: {`,
            `    paragraph: defaultBlockSpecs.paragraph,`,
            `    heading: createHeadingBlockSpec({`,
            `      levels: [1, 2, 3],`,
            `      allowToggleHeadings: false,`,
            `    }),`,
            `  },`,
            `  inlineContentSpecs: {`,
            `    text: defaultInlineContentSpecs.text,`,
            `    link: defaultInlineContentSpecs.link,`,
            `  },`,
            `  styleSpecs: {`,
            `    bold: defaultStyleSpecs.bold,`,
            `    italic: defaultStyleSpecs.italic,`,
            `    underline: defaultStyleSpecs.underline,`,
            `    strike: defaultStyleSpecs.strike,`,
            `    code: defaultStyleSpecs.code,`,
            `    textColor: defaultStyleSpecs.textColor,`,
            `    backgroundColor: defaultStyleSpecs.backgroundColor,`,
            `  },`,
            `});`,
          ].join("\n"),
        );

        const check = spawnSync(
          process.execPath,
          [tscBin, "-p", consumerTsconfig],
          { encoding: "utf8" },
        );
        expect(check.status, check.stdout + check.stderr).toBe(0);
      } finally {
        rmSync(tempDir, { recursive: true, force: true });
      }
    },
  );
});
