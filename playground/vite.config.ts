import react from "@vitejs/plugin-react";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { webpackStats } from "rollup-plugin-webpack-stats";
import Inspect from "vite-plugin-inspect";

import tailwindcss from "@tailwindcss/vite";

import { defineConfig, type Plugin } from "vite-plus";
import { buildCacheInputs } from "../scripts/build-cache-inputs.js";
import { typescriptBuild } from "../scripts/vite-typescript-build.js";
import { examples } from "./src/examples.gen.js";

const relativeCIStatsFile = "relative-ci/webpack-stats.json";
const pagesPreview = process.env.BLOCKNOTE_PLAYGROUND_PR_PREVIEW === "1";
// Cache replay overlays files, so deployments without sourcemaps need
// separate output directories from the local build.
const outDir = pagesPreview
  ? "dist-pr-preview"
  : process.env.VERCEL
    ? "dist-vercel"
    : "dist";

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

function staticExamplePages(): Plugin {
  return {
    name: "blocknote-static-example-pages",
    apply: "build",
    writeBundle({ dir }, bundle) {
      const index = bundle["index.html"];
      if (!dir || index?.type !== "asset" || typeof index.source !== "string") {
        throw new Error("Static playground previews require an HTML entry");
      }

      // Pages has no SPA rewrite. Give each example a real entry page,
      // preserving its pathname, query string, and fragment.
      const routes = Object.values(examples).flatMap(({ projects }) =>
        projects.map(({ fullSlug }) => fullSlug),
      );
      for (const route of ["", ...routes]) {
        const pathToRoot = route ? "../".repeat(route.split("/").length) : "./";
        const html = index.source
          .replace(/(src|href)="\.\//g, `$1="${pathToRoot}`)
          .replace(
            "</head>",
            `<meta name="blocknote-playground-root" content="${pathToRoot}" />\n  </head>`,
          );
        const directory = resolve(dir, route);
        mkdirSync(directory, { recursive: true });
        writeFileSync(resolve(directory, "index.html"), html);
      }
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
export default defineConfig(((conf: { command: string }) => ({
  base: pagesPreview ? "./" : "/",
  run: {
    tasks: {
      build: {
        command: "vp build",
        cache: {
          // These flags change which files the build emits.
          env: [
            "VERCEL",
            "BLOCKNOTE_RELATIVE_CI_STATS",
            "BLOCKNOTE_PLAYGROUND_PR_PREVIEW",
          ],
          input: [
            ...buildCacheInputs("playground"),
            "!dist-pr-preview/**",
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
    typescriptBuild("typecheck"),
    react(),
    ...(pagesPreview ? [staticExamplePages()] : []),
    // Only the RelativeCI upload in GitHub Actions consumes this report.
    ...(process.env.BLOCKNOTE_RELATIVE_CI_STATS === "1"
      ? [webpackStats(), moveRelativeCIStats()]
      : []),
    Inspect(),
    tailwindcss(),
  ],
  optimizeDeps: {
    // link: ['vite-react-ts-components'],
  },
  build: {
    outDir,
    // Keep deployed builds small; retain sourcemaps for local builds.
    sourcemap: !pagesPreview && !process.env.VERCEL,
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
})) as Parameters<typeof defineConfig>[0]);
