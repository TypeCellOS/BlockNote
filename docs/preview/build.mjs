import { execFileSync } from "node:child_process";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const docs = fileURLToPath(new URL("../", import.meta.url));
const [basePath, destination] = process.argv.slice(2);
if (
  !/^\/(?:[\w.-]+\/)*docs-preview\/pr-[1-9]\d*$/.test(basePath ?? "") ||
  !destination
) {
  throw new Error(
    "Usage: node docs/preview/build.mjs /BlockNote/docs-preview/pr-123 <new output directory>",
  );
}

// Next scans the app directory for routes. Stage only the documentation routes
// so the export never loads the production proxy, auth or instrumentation.
// Stage beside docs so MDX type tables can still read ../packages.
const project = mkdtempSync(path.join(docs, "../.docs-preview-"));
try {
  for (const entry of [
    "app/docs",
    "app/global.css",
    "app/gradients.css",
    "app/layout.tsx",
    "app/styles.css",
    "components",
    "content/docs",
    "lib",
    "mdx-components.tsx",
    "package.json",
    "postcss.config.mjs",
    "public",
    "source.config.ts",
  ]) {
    cpSync(path.join(docs, entry), path.join(project, entry), {
      recursive: true,
      filter: (source) =>
        ![
          "components/example/generated",
          "public/video",
          "public/img/screenshots/home",
        ].includes(path.relative(docs, source)),
    });
  }
  symlinkSync(
    path.join(docs, "node_modules"),
    path.join(project, "node_modules"),
  );
  cpSync(
    path.join(docs, "preview/next.config.mjs"),
    path.join(project, "next.config.mjs"),
  );
  cpSync(
    path.join(docs, "preview/MDXExample.tsx"),
    path.join(project, "components/MDXExample.tsx"),
  );
  // Keep the production auth client and its dependencies out of the export.
  writeFileSync(
    path.join(project, "components/AuthNavButton.tsx"),
    "export function AuthNavButton() { return null; }\n",
  );

  mkdirSync(path.join(project, "app/search-index.json"));
  cpSync(
    path.join(docs, "app/api/search/route.ts"),
    path.join(project, "app/search-index.json/route.ts"),
  );
  const tsconfig = JSON.parse(
    readFileSync(path.join(docs, "tsconfig.json"), "utf8"),
  );
  tsconfig.include = [
    "next-env.d.ts",
    "app/**/*.ts",
    "app/**/*.tsx",
    ".next/types/**/*.ts",
  ];
  writeFileSync(path.join(project, "tsconfig.json"), JSON.stringify(tsconfig));

  const options = {
    cwd: project,
    stdio: "inherit",
    env: { ...process.env, NEXT_PUBLIC_DOCS_PREVIEW_BASE_PATH: basePath },
  };
  execFileSync(path.join(docs, "node_modules/.bin/fumadocs-mdx"), [], options);
  execFileSync(path.join(docs, "node_modules/.bin/next"), ["build"], options);

  const output = path.join(project, "out");
  writeFileSync(
    path.join(output, "index.html"),
    `<!doctype html>
<html lang="en">
  <meta charset="utf-8">
  <meta name="robots" content="noindex">
  <meta http-equiv="refresh" content="0; url=./docs/">
  <title>BlockNote docs preview</title>
  <a href="./docs/">Open the docs preview</a>
</html>\n`,
  );
  mkdirSync(destination);
  cpSync(output, destination, { recursive: true });
} finally {
  rmSync(project, { recursive: true, force: true });
}
