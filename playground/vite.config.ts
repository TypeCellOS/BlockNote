import react from "@vitejs/plugin-react";
import { execFile } from "node:child_process";
import { mkdirSync, renameSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { promisify } from "node:util";
import { webpackStats } from "rollup-plugin-webpack-stats";
import Inspect from "vite-plugin-inspect";

import tailwindcss from "@tailwindcss/vite";

import { defineConfig, type Plugin, type UserConfig } from "vite-plus";
import { buildCacheInputs } from "../scripts/build-cache-inputs.js";
import { typescriptBuild } from "../scripts/vite-typescript-build.js";

const relativeCIStatsFile = "relative-ci/webpack-stats.json";
// Task-cache replay overlays files, so Vercel must not share the local
// output directory, which can contain sourcemaps not emitted on Vercel.
const outDir = process.env.VERCEL ? "dist-vercel" : "dist";

function moveRelativeCIStats(): Plugin {
  return {
    name: "blocknote-relative-ci-stats",
    apply: "build",
    writeBundle({ dir }) {
      if (!dir) {
        throw new Error("RelativeCI stats require a build output directory");
      }
      // Cache replay can leave extra files in dist, so keep CI data separate.
      const file = resolve(__dirname, relativeCIStatsFile);
      mkdirSync(dirname(file), { recursive: true });
      renameSync(resolve(dir, "webpack-stats.json"), file);
    },
  };
}

function weavonWasm(): Plugin {
  let build: Promise<unknown> | undefined;
  return {
    name: "blocknote-weavon-wasm",
    apply: "serve",
    async load(id) {
      // Only contributors opening the conversion example need Rust. Share
      // one build between the editor and its worker.
      if (id.endsWith("/packages/import-export/pkg/index.mjs")) {
        build ??= promisify(execFile)("vp", ["run", "build:wasm"], {
          cwd: resolve(__dirname, "../packages/import-export"),
        }).catch((error) => {
          build = undefined;
          throw error;
        });
        await build;
      }
    },
  };
}

const devAliases: Record<string, string> = {
  "@blocknote/import-export": resolve(
    __dirname,
    "../packages/import-export/src",
  ),
  "@blocknote/core": resolve(__dirname, "../packages/core/src"),
  "@blocknote/react": resolve(__dirname, "../packages/react/src"),
  "@blocknote/ariakit": resolve(__dirname, "../packages/ariakit/src"),
  "@blocknote/mantine": resolve(__dirname, "../packages/mantine/src"),
  "@blocknote/shadcn": resolve(__dirname, "../packages/shadcn/src"),
  "@blocknote/xl-ai": resolve(__dirname, "../packages/xl-ai/src"),
  "@blocknote/xl-docx-exporter": resolve(
    __dirname,
    "../packages/xl-docx-exporter/src",
  ),
  "@blocknote/xl-odt-exporter": resolve(
    __dirname,
    "../packages/xl-odt-exporter/src",
  ),
  "@blocknote/xl-pdf-exporter": resolve(
    __dirname,
    "../packages/xl-pdf-exporter/src",
  ),
  "@blocknote/xl-typst-exporter": resolve(
    __dirname,
    "../packages/xl-typst-exporter/src",
  ),
  "@blocknote/xl-multi-column": resolve(
    __dirname,
    "../packages/xl-multi-column/src",
  ),
  "@blocknote/xl-email-exporter": resolve(
    __dirname,
    "../packages/xl-email-exporter/src",
  ),
  "@blocknote/code-block": resolve(__dirname, "../packages/code-block/src"),
  "@blocknote/math-block": resolve(__dirname, "../packages/math-block/src"),
  "@blocknote/diagram-block": resolve(
    __dirname,
    "../packages/diagram-block/src",
  ),
  // "@liveblocks/react-blocknote": resolve(
  //   __dirname,
  //   "../../liveblocks/packages/liveblocks-react-blocknote/src/",
  // ),
  /*
    This can be used when developing against a local version of liveblocks:

    "@liveblocks/core": path.resolve(__dirname, "../../liveblocks/packages/liveblocks-core/src/"),
    "@liveblocks/react": path.resolve(__dirname, "../../liveblocks/packages/liveblocks-react/src/"),
    "@liveblocks/react-tiptap": path.resolve(__dirname, "../../liveblocks/packages/liveblocks-react-tiptap/src/"),
    "@liveblocks/react-blocknote/styles.css": path.resolve(__dirname, "../../liveblocks/packages/liveblocks-react-blocknote/styles.css"),
    "@liveblocks/react-blocknote": path.resolve(__dirname, "../../liveblocks/packages/liveblocks-react-blocknote/src/"),
    "@liveblocks/react-ui/styles.css": path.resolve(__dirname, "../../liveblocks/packages/liveblocks-react-ui/styles.css"),
    "@liveblocks/react-ui": path.resolve(__dirname, "../../liveblocks/packages/liveblocks-react-ui/src/"),
    "@liveblocks/client": path.resolve(__dirname, "../../liveblocks/packages/liveblocks-client/src/"),
    "@liveblocks/yjs": path.resolve(__dirname, "../../liveblocks/packages/liveblocks-yjs/src/"),
    "@tiptap/suggestion": path.resolve(__dirname, "../node_modules/@tiptap/suggestion/"),
    "yjs": path.resolve(__dirname, "../node_modules/yjs/"),
  */
};

// https://vitejs.dev/config/
export default defineConfig((conf): UserConfig => ({
  run: {
    tasks: {
      build: {
        command: "vp build",
        cache: {
          // These flags change which files the build emits.
          env: ["VERCEL", "BLOCKNOTE_RELATIVE_CI_STATS"],
          input: [
            ...buildCacheInputs("playground"),
            "!dist-vercel/**",
            "!relative-ci/**",
          ],
          output: [
            `${outDir}/**`,
            ...(process.env.BLOCKNOTE_RELATIVE_CI_STATS === "1"
              ? [relativeCIStatsFile]
              : []),
          ],
        },
      },
    },
  },
  plugins: [
    weavonWasm(),
    typescriptBuild("typecheck"),
    react(),
    // Only the RelativeCI upload in GitHub Actions consumes this report.
    ...(process.env.BLOCKNOTE_RELATIVE_CI_STATS === "1"
      ? [webpackStats(), moveRelativeCIStats()]
      : []),
    Inspect(),
    tailwindcss(),
  ],
  optimizeDeps: {
    exclude: ["@blocknote/import-export"],
  },
  build: {
    outDir,
    // Emitting maps for hundreds of chunks strains Vercel's build resources.
    sourcemap: !process.env.VERCEL,
  },
  preview: {
    port: 3000,
    // Bind on all interfaces so the dockerized `test:updateSnaps` flow
    // can reach the host preview server via `host.docker.internal`.
    host: true,
    // Vite 5.1+ blocks unknown Host headers as a DNS-rebinding mitigation;
    // whitelist the Docker gateway hostname used by the e2e tests.
    allowedHosts: ["host.docker.internal"],
  },
  resolve: {
    alias:
      conf.command === "build"
        ? {
            // The exporters' optional peer dependencies, used by their
            // subpath entries (`…/diagram-block`, `…/math-block`). They
            // can't be resolved from the workspace-linked exporter packages
            // when those packages' devDependencies aren't installed (e.g.
            // Vercel's filtered install), making Vite substitute an empty
            // `__vite-optional-peer-dep` stub that fails the build - so
            // resolve them from the playground's own dependencies instead.
            // Points at `src/` (like the dev aliases): the prefix replace
            // bypasses the package's exports map, and only under `src/` do
            // subpath imports (`…/diagram-block/docx-exporter`) land on
            // real directories with index files.
            "@blocknote/diagram-block": resolve(
              __dirname,
              "../packages/diagram-block/src",
            ),
            // Same treatment for the typst exporter: the pdf-ua example and
            // the math/diagram `typst-exporter` subpaths import it, and its
            // optional-peer status in those packages means Vercel's filtered
            // install would leave it unresolvable from their dist builds.
            "@blocknote/xl-typst-exporter": resolve(
              __dirname,
              "../packages/xl-typst-exporter/src",
            ),
            // math-block's typst entry's optional peer, resolved from the
            // playground's own dependencies (like katex below).
            tex2typst: resolve(__dirname, "node_modules/tex2typst"),
            katex: resolve(__dirname, "node_modules/katex"),
          }
        : devAliases,
  },
}));
