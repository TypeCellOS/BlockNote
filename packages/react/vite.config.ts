import react from "@vitejs/plugin-react";
import * as path from "path";
import { configDefaults, defineConfig, type UserConfig } from "vite-plus";
import pkg from "./package.json";
import { libraryBuildTask } from "../../scripts/build-cache-inputs.js";
import { typescriptBuild } from "../../scripts/vite-typescript-build.js";
// import eslintPlugin from "vite-plugin-eslint";

// https://vitejs.dev/config/
export default defineConfig(
  (conf) =>
    ({
      run: {
        tasks: { build: libraryBuildTask("packages/react") },
      },
      test: {
        // Preserve Vitest 4 mock history during the toolchain upgrade.
        clearMocks: false,
        setupFiles: ["../../tests/vitestSetup.node-fixtures.ts"],
        // `.browser.test` files need a real browser; the tests package's
        // browser suite runs them.
        exclude: [
          ...configDefaults.exclude,
          "**/*.browser.test.*",
          "**/*.screen-reader.test.ts",
        ],
      },
      plugins: [typescriptBuild(), react()],
      // used so that vitest resolves the core package from the sources instead of the built version
      resolve: {
        alias:
          conf.command === "build"
            ? ({
                // Vite 8's postcss-import can't resolve bare package specifiers in CSS @import
                "@blocknote/core/style.css": path.resolve(
                  __dirname,
                  "../core/dist/style.css",
                ),
              } as Record<string, string>)
            : ({
                // load live from sources with live reload working
                "@blocknote/core": path.resolve(__dirname, "../core/src/"),
              } as Record<string, string>),
      },
      build: {
        sourcemap: false,
        lib: {
          entry: {
            "blocknote-react": path.resolve(__dirname, "src/index.ts"),
            // Keep the color scheme hook usable without loading the editor.
            usePrefersColorScheme: path.resolve(
              __dirname,
              "src/hooks/usePrefersColorScheme.ts",
            ),
            comments: path.resolve(__dirname, "src/comments.ts"),
            versioning: path.resolve(__dirname, "src/versioning.ts"),
          },
          name: "blocknote-react",
          cssFileName: "style",
          formats: ["es"],
          fileName: (_format, entryName) => `${entryName}.js`,
        },
        rollupOptions: {
          // make sure to externalize deps that shouldn't be bundled
          // into your library
          external: (source) => {
            // Bundle react-icons into the output (tree-shaken) so consumers
            // don't need to install it as a peer/runtime dependency.
            const bundledDeps = ["react-icons"];
            if (
              bundledDeps.some(
                (dep) => source === dep || source.startsWith(dep + "/"),
              )
            ) {
              return false;
            }
            if (
              Object.keys({
                ...pkg.dependencies,
                ...((pkg as any).peerDependencies || {}),
                ...pkg.devDependencies,
              }).some((dep) => source === dep || source.startsWith(dep + "/"))
            ) {
              return true;
            }
            return (
              source.startsWith("react/") ||
              source.startsWith("react-dom/") ||
              source.startsWith("prosemirror-") ||
              source.startsWith("@tiptap/") ||
              source.startsWith("@blocknote/") ||
              source.startsWith("@shikijs/") ||
              source.startsWith("node:")
            );
          },
        },
      },
    }) as UserConfig,
);
