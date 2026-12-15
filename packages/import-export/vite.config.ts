import { resolve } from "node:path";
import { defineConfig } from "vite-plus";
import { libraryBuildTask } from "../../scripts/build-cache-inputs.js";
import { typescriptBuild } from "../../scripts/vite-typescript-build.js";

export default defineConfig({
  run: {
    tasks: {
      build: libraryBuildTask("packages/import-export", ["build:wasm"]),
      "build:wasm": {
        command: "node scripts/build-wasm.mjs",
        cache: {
          input: ["scripts/build-wasm.mjs"],
          output: [
            "pkg/weavon.mjs",
            "pkg/weavon.d.mts",
            "pkg/weavon_wasm.wasm",
            "pkg/LICENSE-*",
            "pkg/THIRD_PARTY_NOTICES.md",
            "pkg/third_party/licences/**",
          ],
        },
      },
      test: {
        command: "vp test --run",
        dependsOn: ["build:wasm"],
      },
    },
  },
  plugins: [typescriptBuild()],
  build: {
    sourcemap: false,
    lib: {
      entry: resolve(__dirname, "src/index.ts"),
      formats: ["es"],
      fileName: () => "blocknote-import-export.js",
    },
    rollupOptions: {
      // The consuming app resolves and emits the WASM next to its loader.
      external: ["../pkg/index.mjs"],
    },
  },
});
