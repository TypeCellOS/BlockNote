import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vite-plus/test";
import { prepareDeclarations } from "../../../../scripts/vite-typescript-build.js";

function createBuiltPackage() {
  const root = mkdtempSync(join(tmpdir(), "blocknote-declarations-"));
  onTestFinished(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ["src", "node_modules"]) {
    mkdirSync(join(root, dir));
  }
  writeFileSync(join(root, "tsconfig.json"), "{}");
  writeFileSync(join(root, "src/index.ts"), "export const x = 1;");
  const state = prepareDeclarations(root, true)!;
  mkdirSync(join(root, "types"));
  writeFileSync(join(root, "types/index.d.ts"), "export declare const x = 1;");
  writeFileSync(state.info, "compiler state");
  state.save();
  return root;
}

it("reuses declarations after an edit, then cleans up after an interrupted build", () => {
  const root = createBuiltPackage();
  writeFileSync(join(root, "src/index.ts"), "export const x = 2;");
  const state = prepareDeclarations(root, true)!;
  expect(existsSync(state.info)).toBe(true);
  expect(existsSync(join(root, "types/index.d.ts"))).toBe(true);

  // The compiler never finished, so there is no save() call.
  prepareDeclarations(root, true);
  expect(existsSync(state.info)).toBe(false);
  expect(existsSync(join(root, "types"))).toBe(false);
});

it.for([
  { action: "delete", file: "src/index.ts" },
  { action: "delete", file: "types/index.d.ts" },
  { action: "replace", file: "types/index.d.ts" },
  { action: "replace", file: "tsconfig.json" },
])("discards compiler state after $action: $file", ({ action, file }) => {
  const root = createBuiltPackage();
  if (action === "delete") {
    rmSync(join(root, file));
  } else {
    writeFileSync(join(root, file), "changed");
  }
  const state = prepareDeclarations(root, true)!;
  expect(existsSync(state.info)).toBe(false);
  expect(existsSync(join(root, "types"))).toBe(false);
});

it("starts clean when incremental compilation is disabled in CI", () => {
  const root = createBuiltPackage();
  expect(prepareDeclarations(root, false)).toBeUndefined();
  expect(existsSync(join(root, "types"))).toBe(false);
});
