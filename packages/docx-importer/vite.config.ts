import { defineConfig } from "vite-plus";
import { libraryBuildTask } from "../../scripts/build-cache-inputs.js";
import { typescriptBuild } from "../../scripts/vite-typescript-build.js";

export default defineConfig({
  run: {
    tasks: {
      "build:wasm": {
        command:
          "cd rust && wasm-pack build --target web --release --no-pack --no-opt --out-dir ../pkg --out-name blocknote_docspec_wasm --locked",
        cache: {
          input: [
            "vite.config.ts",
            { pattern: "pnpm-lock.yaml", base: "workspace" },
            "rust/Cargo.{toml,lock}",
            "rust/rust-toolchain.toml",
            "rust/src/**",
          ],
          output: ["pkg/**"],
        },
      },
      build: libraryBuildTask("packages/docx-importer", ["build:wasm"]),
      test: {
        command: "vp test --run",
        dependsOn: ["build:wasm"],
      },
    },
  },
  test: { globals: true },
  plugins: [typescriptBuild()],
  build: {
    lib: {
      entry: "src/index.ts",
      formats: ["es"],
      fileName: () => "blocknote-docx-importer.js",
    },
    rollupOptions: {
      // The generated glue locates the WASM next to itself.
      external: ["@blocknote/docx-importer/pkg"],
    },
  },
});
