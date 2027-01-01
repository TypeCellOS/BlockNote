import react from "@vitejs/plugin-react";
import { mkdirSync, renameSync } from "node:fs";
import { dirname, resolve } from "node:path";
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

const devAliases: Record<string, string> = {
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
  css: { transformer: "lightningcss" },
  plugins: [
    typescriptBuild("typecheck"),
    react(),
    // Only the RelativeCI upload in GitHub Actions consumes this report.
    ...(process.env.BLOCKNOTE_RELATIVE_CI_STATS === "1"
      ? [webpackStats(), moveRelativeCIStats()]
      : []),
    Inspect(),
    tailwindcss(),
  ],
  build: {
    outDir,
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // Cache the React client across playground edits. Keep server
            // rendering code lazy for examples that need it.
            {
              name: "react-client",
              test: /node_modules\/react-dom\/client\.js$/,
            },
            // Keep the router and menu cached when the example list changes.
            {
              name: "router",
              test: /node_modules\/(?:@remix-run\/router|react-router(?:-dom)?)\//,
            },
            {
              name: "mantine-shell",
              // Group only the menu components. Matching all of Mantine would
              // preload controls used exclusively by lazy examples.
              test: /node_modules\/@mantine\/core\/esm\/components\/(?:AppShell|TextInput|ScrollArea)\//,
            },
          ],
        },
      },
    },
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
