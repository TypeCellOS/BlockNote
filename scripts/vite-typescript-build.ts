import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, relative } from "node:path";
import type { Plugin } from "vite-plus";

// TypeScript tracks edits, but won't prune deleted sources or recreate missing
// declarations. A cache restore can also swap outputs under a local compiler.
function declarationInputs(root: string) {
  const sources = readdirSync(join(root, "src"), {
    recursive: true,
    encoding: "utf8",
  });
  return JSON.stringify([
    readFileSync(join(root, "tsconfig.json"), "utf8"),
    sources.sort((a, b) => a.localeCompare(b)),
  ]);
}

function declarationState(root: string, info: string, inputs: string) {
  const hash = createHash("sha256");
  hash.update(inputs);
  hash.update(readFileSync(info));
  const types = join(root, "types");
  const files = readdirSync(types, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => relative(types, join(entry.parentPath, entry.name)))
    .sort((a, b) => a.localeCompare(b));
  for (const file of files) {
    const data = readFileSync(join(types, file));
    hash.update(JSON.stringify([file, data.length]));
    hash.update(data);
  }
  return hash.digest("hex");
}

export function prepareDeclarations(root: string, incremental: boolean) {
  const modules = join(root, "node_modules");
  const types = join(root, "types");
  const info = join(modules, "blocknote.tsbuildinfo");
  const stamp = join(modules, "blocknote-state.tsbuildinfo");
  const inputs =
    incremental && existsSync(modules) ? declarationInputs(root) : undefined;
  const reusable =
    inputs !== undefined &&
    existsSync(info) &&
    existsSync(stamp) &&
    existsSync(types) &&
    readFileSync(stamp, "utf8") === declarationState(root, info, inputs);
  // A failed or interrupted build must leave the next build cold.
  rmSync(stamp, { force: true });
  if (!reusable) {
    rmSync(types, { recursive: true, force: true });
    rmSync(info, { force: true });
  }
  if (inputs === undefined) {
    return;
  }
  return {
    info,
    save() {
      if (inputs === declarationInputs(root)) {
        writeFileSync(stamp, declarationState(root, info, inputs));
      }
    },
  };
}

export function typescriptBuild(
  mode: "declarations" | "typecheck" = "declarations",
): Plugin {
  let root: string;
  let compilation: Promise<Error | undefined>;
  let incremental: ReturnType<typeof prepareDeclarations>;
  return {
    name: "blocknote-typescript-build",
    apply: "build",
    configResolved(config) {
      root = config.root;
    },
    buildStart: {
      order: "pre",
      handler() {
        // Use the project's native TypeScript CLI directly, keeping tsconfig
        // project references and the declaration layout used by package exports.
        const require = createRequire(join(root, "package.json"));
        const compiler = join(
          dirname(require.resolve("typescript/package.json")),
          "bin",
          "tsc",
        );
        incremental =
          mode === "declarations"
            ? prepareDeclarations(root, !process.env.CI)
            : undefined;
        // TypeScript and Rolldown read the same sources but write separate
        // outputs. Join them before Vite starts generating the bundle.
        const child = spawn(
          process.execPath,
          [
            compiler,
            "--project",
            "tsconfig.json",
            "--composite",
            "false",
            ...(incremental
              ? ["--incremental", "--tsBuildInfoFile", incremental.info]
              : ["--incremental", "false"]),
            ...(mode === "declarations"
              ? ["--rootDir", ".", "--noEmitOnError"]
              : ["--noEmit"]),
          ],
          { cwd: root, stdio: "inherit" },
        );
        compilation = new Promise((resolve) => {
          child.once("error", resolve);
          child.once("close", (code, signal) => {
            resolve(
              code === 0
                ? undefined
                : new Error(
                    `TypeScript build failed in ${root}: ${signal ?? code}`,
                  ),
            );
          });
        });
      },
    },
    async buildEnd() {
      const error = await compilation;
      if (error) {
        throw error;
      }
      incremental?.save();
    },
  };
}
