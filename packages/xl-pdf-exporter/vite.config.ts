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
        tasks: { build: libraryBuildTask("packages/xl-pdf-exporter") },
      },
      test: {
        // Preserve Vitest 4 mock history during the toolchain upgrade.
        clearMocks: false,
        setupFiles: [
          "./vitestSetup.ts",
          "../../tests/vitestSetup.node-fixtures.ts",
        ],
        testTimeout: 15000,
        // `.browser.test` files need a real browser; the tests package's
        // browser suite runs them.
        exclude: [...configDefaults.exclude, "**/*.browser.test.*"],
        // assetsInclude: [
        //   "**/*.woff",
        //   "**/*.woff2",
        //   "**/*.ttf",
        //   "**/*.otf",
        // ], // Add other font extensions if needed
      },
      plugins: [typescriptBuild()],
      // used so that vitest resolves the core package from the sources instead of the built version
      resolve: {
        alias:
          conf.command === "build"
            ? ({} as Record<string, string>)
            : ({
                // load live from sources with live reload working
                "@blocknote/core": path.resolve(__dirname, "../core/src/"),
                "@blocknote/react": path.resolve(__dirname, "../react/src/"),
                "@blocknote/xl-multi-column": path.resolve(
                  __dirname,
                  "../xl-multi-column/src/",
                ),
                "@blocknote/xl-typst-exporter": path.resolve(
                  __dirname,
                  "../xl-typst-exporter/src/",
                ),
              } as Record<string, string>),
      },
      server: {
        fs: {
          allow: ["../../shared"], // Allows access to `shared/assets`
        },
      },
      build: {
        // assetsInclude: ["**/*.woff", "**/*.woff2", "**/*.ttf", "**/*.otf"], // Add other font extensions if needed
        sourcemap: false,
        lib: {
          entry: {
            "blocknote-xl-pdf-exporter": path.resolve(
              __dirname,
              "src/index.ts",
            ),
            "react-pdf": path.resolve(__dirname, "src/react-pdf/index.ts"),
            font: path.resolve(__dirname, "src/font/index.ts"),
          },
          name: "blocknote-xl-pdf-exporter",
          formats: ["es"],
          fileName: (_format, entryName) => `${entryName}.js`,
        },
        rollupOptions: {
          // make sure to externalize deps that shouldn't be bundled
          // into your library
          external: (source) => {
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
