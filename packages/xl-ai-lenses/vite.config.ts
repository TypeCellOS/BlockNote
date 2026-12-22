import * as path from "path";
import { configDefaults, defineConfig, type UserConfig } from "vite-plus";
import pkg from "./package.json";
import { buildCacheInputs } from "../../scripts/build-cache-inputs.js";

// https://vitejs.dev/config/
export default defineConfig(
  (conf) =>
    ({
      run: {
        tasks: {
          build: {
            command:
              "tsc --project tsconfig.json --composite false --incremental false --rootDir . && vp build",
            cache: {
              input: [
                ...buildCacheInputs("packages/xl-ai-lenses"),
                { pattern: "!**/*.tsbuildinfo", base: "workspace" },
              ],
              // `types/**` must be declared too: a cache replay that restores only
              // dist/ leaves consumers without declarations (tsc is skipped).
              output: ["dist/**", "types/**", "!dist/*.tsbuildinfo"],
            },
          },
        },
      },
      test: {
        // Preserve Vitest 4 mock history during the toolchain upgrade.
        clearMocks: false,
        // The Node tests have no DOM. A test that needs one (the markdown
        // conversions of BlockNote do) is a browser test: the suite of
        // `tests/vite.config.browser.ts` runs it.
        exclude: [...configDefaults.exclude, "**/*.browser.test.*"],
        // The global `it` gets the editor fixtures (`setupEditor`).
        setupFiles: ["../../tests/vitestSetup.node-fixtures.ts"],
      },
      // The tests resolve the BlockNote packages from their sources, not from
      // their built versions.
      resolve: {
        alias:
          conf.command === "build"
            ? ({} as Record<string, string>)
            : ({
                "@blocknote/core": path.resolve(__dirname, "../core/src/"),
                "@blocknote/react": path.resolve(__dirname, "../react/src/"),
                "@blocknote/xl-ai": path.resolve(__dirname, "../xl-ai/src/"),
              } as Record<string, string>),
      },
      build: {
        sourcemap: false,
        lib: {
          entry: {
            "blocknote-xl-ai-lenses": path.resolve(__dirname, "src/index.ts"),
            client: path.resolve(__dirname, "src/client/index.ts"),
            locales: path.resolve(__dirname, "src/locales.ts"),
            react: path.resolve(__dirname, "src/react/index.ts"),
            server: path.resolve(__dirname, "src/server.ts"),
            y: path.resolve(__dirname, "src/y.ts"),
          },
          name: "blocknote-xl-ai-lenses",
          cssFileName: "style",
          formats: ["es"],
          fileName: (_format, entryName) => `${entryName}.js`,
        },
        rollupOptions: {
          // Each dependency stays outside the bundle, also React with its
          // subpaths (`react/jsx-runtime`).
          external: (source) =>
            Object.keys({
              ...pkg.dependencies,
              ...pkg.peerDependencies,
              ...pkg.devDependencies,
            }).some((dep) => source === dep || source.startsWith(dep + "/")),
        },
      },
    }) as UserConfig,
);
